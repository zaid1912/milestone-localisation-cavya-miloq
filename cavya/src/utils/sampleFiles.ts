export interface SampleFile {
  name: string;
  fileName: string;
  path: string;
  documentType?: string;
  sourceLanguage: string;
  targetLanguages: string[];
  description: string;
}

export const sampleFiles: SampleFile[] = [
  {
    name: "Patent Document",
    fileName: "Patent.pdf",
    path: "/Patent.pdf",
    documentType: "PATENTS",
    sourceLanguage: "English",
    targetLanguages: ["Spanish"],
    description: "Sample patent document for testing glossary generation",
  },
  {
    name: "Owner's Manual",
    fileName: "Owner's Manual.pdf",
    path: "/Owner's Manual.pdf",
    documentType: "PRODUCT__USER_MANUAL",
    sourceLanguage: "English",
    targetLanguages: ["Spanish"],
    description: "Sample user manual for testing glossary generation",
  },
  {
    name: "Marketing Brochure",
    fileName: "Brochure.pdf",
    path: "/Brochure.pdf",
    documentType: "MARKETING_BLOG_NEWSLETTER_BROCHURE",
    sourceLanguage: "English",
    targetLanguages: ["Spanish"],
    description:
      "Sample marketing brochure for testing styleguide and glossary generation",
  },
];

export async function loadSampleFile(sampleFile: SampleFile): Promise<File> {
  try {
    const response = await fetch(sampleFile.path);
    if (!response.ok) {
      throw new Error(`Failed to load sample file: ${response.statusText}`);
    }
    const blob = await response.blob();
    return new File([blob], sampleFile.fileName, { type: "application/pdf" });
  } catch (error) {
    console.error("Error loading sample file:", error);
    throw error;
  }
}
