import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient, SupabaseClient } from '@supabase/supabase-js';

@Injectable()
export class SupabaseService {
  private readonly logger = new Logger(SupabaseService.name);

  private supabase: SupabaseClient; // anon client (public)
  private adminSupabase: SupabaseClient; // service role client (admin)

  constructor(private configService: ConfigService) {
    const supabaseUrl = this.configService.get<string>('SUPABASE_URL');
    const supabaseAnonKey = this.configService.get<string>('SUPABASE_ANON_KEY');
    const supabaseServiceKey = this.configService.get<string>(
      'SUPABASE_SERVICE_ROLE_KEY',
    );
    const bucketName =
      this.configService.get<string>('SUPABASE_BUCKET_NAME') || 'miloq-backend';

    if (!supabaseUrl || !supabaseAnonKey || !supabaseServiceKey) {
      throw new Error(
        'SUPABASE_URL, SUPABASE_ANON_KEY, and SUPABASE_SERVICE_ROLE_KEY must be defined',
      );
    }

    // Public client (for reads)
    this.supabase = createClient(supabaseUrl, supabaseAnonKey);

    // Admin client (for uploads/deletes)
    this.adminSupabase = createClient(supabaseUrl, supabaseServiceKey);

    this.logger.log(`Supabase initialized with bucket: ${bucketName}`);
  }

  async checkBucketExists(): Promise<boolean> {
    const bucketName =
      this.configService.get<string>('SUPABASE_BUCKET_NAME') || 'miloq-backend';
    try {
      const { data, error } = await this.adminSupabase.storage.listBuckets();
      if (error) {
        this.logger.error(`Error checking buckets: ${error.message}`);
        return false;
      }

      const bucketExists = data.some((bucket) => bucket.name === bucketName);
      this.logger.log(`Bucket '${bucketName}' exists: ${bucketExists}`);

      if (!bucketExists) {
        this.logger.warn(
          `Available buckets: ${data.map((b) => b.name).join(', ')}`,
        );
      }

      return bucketExists;
    } catch (error) {
      this.logger.error(`Error checking bucket existence: ${error.message}`);
      return false;
    }
  }

  async uploadFile(
    fileBuffer: Buffer,
    fileName: string,
    projectId: string,
    userId: string,
  ): Promise<string> {
    try {
      const bucketName =
        this.configService.get<string>('SUPABASE_BUCKET_NAME') ||
        'miloq-backend';

      // Check bucket with admin client
      const bucketExists = await this.checkBucketExists();
      if (!bucketExists) {
        throw new Error(
          `Storage bucket '${bucketName}' not found. Please create the bucket in Supabase Storage or check your SUPABASE_BUCKET_NAME environment variable.`,
        );
      }

      // Sanitize filename for storage while preserving original for database
      const sanitizedFileName = this.sanitizeFileName(fileName);
      const filePath = `${projectId}/${userId}/${Date.now()}-${sanitizedFileName}`;
      const mimeType = this.getMimeType(fileName);

      // Use admin client for uploading
      const { error } = await this.adminSupabase.storage
        .from(bucketName)
        .upload(filePath, fileBuffer, {
          contentType: mimeType,
          cacheControl: '3600',
          upsert: false,
        });

      if (error) {
        this.logger.error(`Supabase upload error: ${error.message}`);
        throw new Error(`File upload failed: ${error.message}`);
      }

      const { data: urlData } = this.supabase.storage
        .from(bucketName)
        .getPublicUrl(filePath);

      this.logger.log(`File uploaded successfully: ${filePath} (${mimeType})`);
      return urlData.publicUrl;
    } catch (error) {
      this.logger.error(`File upload error: ${error.message}`);
      throw new Error(`File upload failed: ${error.message}`);
    }
  }

  // keep downloadFile, deleteFile, getFileUrl the same
  // deleteFile should also use admin client
  async downloadFileAsString(fileUrl: string): Promise<string> {
    const bucketName =
      this.configService.get<string>('SUPABASE_BUCKET_NAME') || 'miloq-backend';
    try {
      const urlParts = fileUrl.split('/');
      const filePath = urlParts.slice(-3).join('/');

      const { data, error } = await this.supabase.storage
        .from(bucketName)
        .download(filePath);

      if (error) {
        this.logger.error(`Supabase download error: ${error.message}`);
        throw new Error(`File download failed: ${error.message}`);
      }

      const fileContent = await data.text();
      this.logger.log(`File downloaded successfully: ${filePath}`);
      return fileContent;
    } catch (error) {
      this.logger.error(`File download error: ${error.message}`);
      throw new Error(`File download failed: ${error.message}`);
    }
  }

  async downloadFileAsBuffer(fileUrl: string): Promise<Buffer> {
    const bucketName =
      this.configService.get<string>('SUPABASE_BUCKET_NAME') || 'miloq-backend';
    try {
      const urlParts = fileUrl.split('/');
      const filePath = urlParts.slice(-3).join('/');

      const { data, error } = await this.supabase.storage
        .from(bucketName)
        .download(filePath);

      if (error) {
        this.logger.error(`Supabase download error: ${error.message}`);
        throw new Error(`File download failed: ${error.message}`);
      }

      const arrayBuffer = await data.arrayBuffer();
      const buffer = Buffer.from(arrayBuffer);
      this.logger.log(`File downloaded successfully as buffer: ${filePath}`);
      return buffer;
    } catch (error) {
      this.logger.error(`File download error: ${error.message}`);
      throw new Error(`File download failed: ${error.message}`);
    }
  }

  async deleteFile(fileUrl: string): Promise<void> {
    const bucketName =
      this.configService.get<string>('SUPABASE_BUCKET_NAME') || 'miloq-backend';
    try {
      const urlParts = fileUrl.split('/');
      const filePath = urlParts.slice(-3).join('/');

      const { error } = await this.adminSupabase.storage
        .from(bucketName)
        .remove([filePath]);

      if (error) {
        this.logger.error(`Supabase delete error: ${error.message}`);
        throw new Error(`File deletion failed: ${error.message}`);
      }

      this.logger.log(`File deleted successfully: ${filePath}`);
    } catch (error) {
      this.logger.error(`File deletion error: ${error.message}`);
      throw new Error(`File deletion failed: ${error.message}`);
    }
  }

  private sanitizeFileName(fileName: string): string {
    // Extract file extension
    const lastDotIndex = fileName.lastIndexOf('.');
    const name =
      lastDotIndex > 0 ? fileName.substring(0, lastDotIndex) : fileName;
    const extension = lastDotIndex > 0 ? fileName.substring(lastDotIndex) : '';

    // Replace Unicode and special characters with safe alternatives
    const sanitizedName = name
      // Replace Unicode characters with ASCII equivalents or remove them
      .normalize('NFD') // Decompose Unicode characters
      .replace(/[\u0300-\u036f]/g, '') // Remove combining diacritical marks
      // Replace common Unicode characters with ASCII equivalents
      .replace(/[àáâãäå]/g, 'a')
      .replace(/[èéêë]/g, 'e')
      .replace(/[ìíîï]/g, 'i')
      .replace(/[òóôõö]/g, 'o')
      .replace(/[ùúûü]/g, 'u')
      .replace(/[ñ]/g, 'n')
      .replace(/[ç]/g, 'c')
      .replace(/[ß]/g, 'ss')
      .replace(
        /[äöü]/g,
        (match) => ({ ä: 'ae', ö: 'oe', ü: 'ue' })[match] || match,
      )
      // Replace remaining non-ASCII characters with underscore
      .replace(/[^\x00-\x7F]/g, '_')
      // Replace spaces and other whitespace with underscores
      .replace(/\s+/g, '_')
      // Whitelist storage-safe characters only. Supabase Storage rejects keys
      // containing characters like [ ] ( ) and others ("Invalid key" error),
      // so keep only alphanumerics, dot, dash and underscore; replace the rest.
      .replace(/[^a-zA-Z0-9._-]/g, '_')
      // Remove multiple consecutive underscores
      .replace(/_+/g, '_')
      // Remove leading/trailing underscores
      .replace(/^_+|_+$/g, '');

    // Ensure the name is not empty
    const finalName = sanitizedName || 'file';

    // Limit filename length to prevent issues (keep under 200 chars total)
    const maxNameLength = 180 - extension.length;
    const truncatedName =
      finalName.length > maxNameLength
        ? finalName.substring(0, maxNameLength)
        : finalName;

    return truncatedName + extension;
  }

  private getMimeType(fileName: string): string {
    const ext = fileName.split('.').pop()?.toLowerCase();
    switch (ext) {
      case 'xml':
      case 'xliff':
        return 'application/xml';
      case 'csv':
        return 'text/csv';
      case 'md':
        return 'text/markdown';
      case 'txt':
        return 'text/plain';
      default:
        return 'application/octet-stream';
    }
  }
}
