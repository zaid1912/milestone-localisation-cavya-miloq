import { CheckCategory, Severity } from '@prisma/client';

/**
 * Tags for grouping checks across categories
 */
export enum CheckTag {
  CRITICAL = 'critical', // Must-fix issues (broken tags, missing content)
  RECOMMENDED = 'recommended', // Best practice checks
  FORMATTING = 'formatting', // Whitespace, line breaks, etc.
  CONSISTENCY = 'consistency', // Translation consistency
  OPTIONAL = 'optional', // Info-level checks
  TECHNICAL = 'technical', // Technical content (URLs, emails, phone numbers)
}

/**
 * Metadata for a single check type
 */
export interface CheckMetadata {
  /** Unique identifier for the check type (e.g., 'tag_count_mismatch') */
  checkType: string;
  /** Category this check belongs to */
  category: CheckCategory;
  /** Display name for the check */
  displayName: string;
  /** Detailed description of what this check does */
  description: string;
  /** Tags for grouping and filtering */
  tags: CheckTag[];
  /** Default severity level */
  severity: Severity;
  /** Whether this check is enabled by default */
  defaultEnabled: boolean;
}

/**
 * Complete metadata for all available QA checks
 */
export const CHECK_METADATA: CheckMetadata[] = [
  // ========== TAGS CATEGORY ==========
  {
    checkType: 'tag_count_mismatch',
    category: 'TAGS',
    displayName: 'Tag Count Mismatch',
    description: 'Number of tags differs between source and target',
    tags: [CheckTag.CRITICAL, CheckTag.TECHNICAL],
    severity: 'error',
    defaultEnabled: true,
  },
  {
    checkType: 'tag_type_mismatch',
    category: 'TAGS',
    displayName: 'Tag Type Mismatch',
    description: 'Tag types differ between source and target',
    tags: [CheckTag.CRITICAL, CheckTag.TECHNICAL],
    severity: 'error',
    defaultEnabled: true,
  },
  {
    checkType: 'unclosed_tags',
    category: 'TAGS',
    displayName: 'Unclosed Tags',
    description: 'Tags are not properly closed in target',
    tags: [CheckTag.CRITICAL, CheckTag.TECHNICAL],
    severity: 'error',
    defaultEnabled: true,
  },
  {
    checkType: 'tag_order_mismatch',
    category: 'TAGS',
    displayName: 'Tag Order Mismatch',
    description: 'Tags appear in different order between source and target',
    tags: [CheckTag.RECOMMENDED, CheckTag.TECHNICAL],
    severity: 'warning',
    defaultEnabled: true,
  },

  // ========== DATES & NUMBERS CATEGORY ==========
  {
    checkType: 'number_count_mismatch',
    category: 'DATES_NUMBERS',
    displayName: 'Number Count Mismatch',
    description: 'Number of numeric values differs between source and target',
    tags: [CheckTag.CRITICAL, CheckTag.TECHNICAL],
    severity: 'warning',
    defaultEnabled: true,
  },
  {
    checkType: 'number_value_mismatch',
    category: 'DATES_NUMBERS',
    displayName: 'Number Value Mismatch',
    description: 'Numeric values in source and target do not match',
    tags: [CheckTag.CRITICAL, CheckTag.TECHNICAL],
    severity: 'warning',
    defaultEnabled: true,
  },
  {
    checkType: 'date_count_mismatch',
    category: 'DATES_NUMBERS',
    displayName: 'Date Count Mismatch',
    description: 'Number of dates differs between source and target',
    tags: [CheckTag.RECOMMENDED, CheckTag.TECHNICAL],
    severity: 'warning',
    defaultEnabled: true,
  },
  {
    checkType: 'alphanumeric_mismatch',
    category: 'DATES_NUMBERS',
    displayName: 'Alphanumeric Code Count Mismatch',
    description:
      'Number of alphanumeric codes differs between source and target',
    tags: [CheckTag.RECOMMENDED, CheckTag.TECHNICAL],
    severity: 'warning',
    defaultEnabled: true,
  },
  {
    checkType: 'alphanumeric_value_mismatch',
    category: 'DATES_NUMBERS',
    displayName: 'Alphanumeric Code Value Mismatch',
    description: 'Alphanumeric codes in source and target do not match',
    tags: [CheckTag.RECOMMENDED, CheckTag.TECHNICAL],
    severity: 'warning',
    defaultEnabled: true,
  },

  // ========== PUNCTUATION CATEGORY ==========
  {
    checkType: 'unmatched_brackets_quotes',
    category: 'PUNCTUATION',
    displayName: 'Unmatched Brackets/Quotes',
    description: 'Brackets or quotes are not properly matched in target',
    tags: [CheckTag.CRITICAL],
    severity: 'warning',
    defaultEnabled: true,
  },
  {
    checkType: 'different_ending_punctuation',
    category: 'PUNCTUATION',
    displayName: 'Different Ending Punctuation',
    description: 'Source and target end with different punctuation marks',
    tags: [CheckTag.RECOMMENDED],
    severity: 'warning',
    defaultEnabled: true,
  },
  {
    checkType: 'missing_ending_punctuation',
    category: 'PUNCTUATION',
    displayName: 'Missing Ending Punctuation',
    description: 'Source has ending punctuation but target does not',
    tags: [CheckTag.RECOMMENDED],
    severity: 'warning',
    defaultEnabled: true,
  },
  {
    checkType: 'space_before_punctuation',
    category: 'PUNCTUATION',
    displayName: 'Space Before Punctuation',
    description: 'Extra space found before punctuation mark',
    tags: [CheckTag.FORMATTING],
    severity: 'warning',
    defaultEnabled: true,
  },
  {
    checkType: 'trailing_space',
    category: 'PUNCTUATION',
    displayName: 'Trailing Space',
    description: 'Extra space at the end of segment',
    tags: [CheckTag.FORMATTING, CheckTag.OPTIONAL],
    severity: 'info',
    defaultEnabled: true,
  },
  {
    checkType: 'leading_space',
    category: 'PUNCTUATION',
    displayName: 'Leading Space',
    description: 'Extra space at the beginning of segment',
    tags: [CheckTag.FORMATTING, CheckTag.OPTIONAL],
    severity: 'info',
    defaultEnabled: true,
  },
  {
    checkType: 'capitalization_mismatch',
    category: 'PUNCTUATION',
    displayName: 'Capitalization Mismatch',
    description: 'Source starts with capital letter but target does not',
    tags: [CheckTag.RECOMMENDED],
    severity: 'warning',
    defaultEnabled: true,
  },
  {
    checkType: 'duplicate_punctuation',
    category: 'PUNCTUATION',
    displayName: 'Duplicate Punctuation',
    description: 'Punctuation mark appears multiple times consecutively',
    tags: [CheckTag.FORMATTING],
    severity: 'warning',
    defaultEnabled: true,
  },
  {
    checkType: 'multiple_spaces',
    category: 'PUNCTUATION',
    displayName: 'Multiple Consecutive Spaces',
    description: 'Multiple spaces found in a row',
    tags: [CheckTag.FORMATTING, CheckTag.OPTIONAL],
    severity: 'info',
    defaultEnabled: true,
  },

  // ========== CONSISTENCY CATEGORY ==========
  {
    checkType: 'inconsistency_in_target',
    category: 'CONSISTENCY',
    displayName: 'Inconsistent Target Translation',
    description: 'Same source text has different translations',
    tags: [CheckTag.CONSISTENCY, CheckTag.RECOMMENDED],
    severity: 'warning',
    defaultEnabled: true,
  },
  {
    checkType: 'inconsistency_in_source',
    category: 'CONSISTENCY',
    displayName: 'Inconsistent Source for Target',
    description: 'Same target text used for different source texts',
    tags: [CheckTag.CONSISTENCY, CheckTag.OPTIONAL],
    severity: 'info',
    defaultEnabled: true,
  },
  {
    checkType: 'source_equals_target',
    category: 'CONSISTENCY',
    displayName: 'Source Equals Target',
    description: 'Source and target text are identical',
    tags: [CheckTag.OPTIONAL],
    severity: 'info',
    defaultEnabled: true,
  },
  {
    checkType: 'email_mismatch',
    category: 'CONSISTENCY',
    displayName: 'Email Count Mismatch',
    description: 'Number of email addresses differs between source and target',
    tags: [CheckTag.RECOMMENDED, CheckTag.TECHNICAL],
    severity: 'warning',
    defaultEnabled: true,
  },
  {
    checkType: 'email_value_mismatch',
    category: 'CONSISTENCY',
    displayName: 'Email Value Mismatch',
    description: 'Email addresses in source and target do not match',
    tags: [CheckTag.RECOMMENDED, CheckTag.TECHNICAL],
    severity: 'warning',
    defaultEnabled: true,
  },

  // ========== TRANSLATION MEMORY CATEGORY ==========
  {
    checkType: 'translation_memory_inconsistency',
    category: 'TRANSLATION_MEMORY',
    displayName: 'Translation Memory Inconsistency',
    description: 'Expected translation based on previous segments is missing',
    tags: [CheckTag.CONSISTENCY, CheckTag.RECOMMENDED],
    severity: 'warning',
    defaultEnabled: true,
  },

  // ========== FORMATTING CATEGORY ==========
  {
    checkType: 'excessive_line_breaks',
    category: 'FORMATTING',
    displayName: 'Excessive Line Breaks',
    description: 'More than 2 consecutive line breaks found',
    tags: [CheckTag.FORMATTING, CheckTag.OPTIONAL],
    severity: 'info',
    defaultEnabled: true,
  },
  {
    checkType: 'tab_character_found',
    category: 'FORMATTING',
    displayName: 'Tab Character Found',
    description: 'Tab character found in target text',
    tags: [CheckTag.FORMATTING, CheckTag.OPTIONAL],
    severity: 'info',
    defaultEnabled: true,
  },
  {
    checkType: 'non_breaking_space',
    category: 'FORMATTING',
    displayName: 'Non-Breaking Space',
    description: 'Non-breaking space character found',
    tags: [CheckTag.FORMATTING, CheckTag.OPTIONAL],
    severity: 'info',
    defaultEnabled: true,
  },
  {
    checkType: 'double_space',
    category: 'FORMATTING',
    displayName: 'Double Space',
    description: 'Multiple consecutive spaces found',
    tags: [CheckTag.FORMATTING],
    severity: 'warning',
    defaultEnabled: true,
  },
  {
    checkType: 'consecutive_dashes',
    category: 'FORMATTING',
    displayName: 'Consecutive Dashes',
    description: 'Multiple dashes found in a row',
    tags: [CheckTag.FORMATTING],
    severity: 'warning',
    defaultEnabled: true,
  },

  // ========== OTHER CATEGORY ==========
  {
    checkType: 'url_count_mismatch',
    category: 'OTHER',
    displayName: 'URL Count Mismatch',
    description: 'Number of URLs differs between source and target',
    tags: [CheckTag.RECOMMENDED, CheckTag.TECHNICAL],
    severity: 'warning',
    defaultEnabled: true,
  },
  {
    checkType: 'url_value_mismatch',
    category: 'OTHER',
    displayName: 'URL Value Mismatch',
    description: 'URLs in source and target do not match',
    tags: [CheckTag.RECOMMENDED, CheckTag.TECHNICAL],
    severity: 'warning',
    defaultEnabled: true,
  },
  {
    checkType: 'phone_count_mismatch',
    category: 'OTHER',
    displayName: 'Phone Count Mismatch',
    description: 'Number of phone numbers differs between source and target',
    tags: [CheckTag.RECOMMENDED, CheckTag.TECHNICAL],
    severity: 'warning',
    defaultEnabled: true,
  },
  {
    checkType: 'phone_value_mismatch',
    category: 'OTHER',
    displayName: 'Phone Value Mismatch',
    description: 'Phone numbers in source and target do not match',
    tags: [CheckTag.RECOMMENDED, CheckTag.TECHNICAL],
    severity: 'warning',
    defaultEnabled: true,
  },

  // ========== TERMINOLOGY CATEGORY ==========
  {
    checkType: 'terminology_mismatch',
    category: 'TERMINOLOGY',
    displayName: 'Terminology Missing',
    description:
      'Expected terminology from term list is missing in translation',
    tags: [CheckTag.CRITICAL, CheckTag.CONSISTENCY],
    severity: 'warning',
    defaultEnabled: true,
  },
];

/**
 * Get metadata for a specific check type
 */
export function getCheckMetadata(checkType: string): CheckMetadata | undefined {
  return CHECK_METADATA.find((meta) => meta.checkType === checkType);
}

/**
 * Get all check types for a category
 */
export function getCheckTypesForCategory(
  category: CheckCategory,
): CheckMetadata[] {
  return CHECK_METADATA.filter((meta) => meta.category === category);
}

/**
 * Get all check types with a specific tag
 */
export function getCheckTypesByTag(tag: CheckTag): CheckMetadata[] {
  return CHECK_METADATA.filter((meta) => meta.tags.includes(tag));
}

/**
 * Get all available categories
 */
export function getAllCategories(): CheckCategory[] {
  const categories = new Set(CHECK_METADATA.map((meta) => meta.category));
  return Array.from(categories);
}

/**
 * Get all available tags
 */
export function getAllTags(): CheckTag[] {
  return Object.values(CheckTag);
}
