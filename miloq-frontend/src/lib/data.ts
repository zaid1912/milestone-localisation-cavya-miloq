export interface Prompt {
  id: string;
  name: string;
  description: string;
  prompt_text: string;
  type: string;
  required_variables: string[];
  required_tags: string[];
  summarizable: boolean;
  ai_summary?: string;
  is_active: boolean;
  is_default: boolean;
  created_at: string;
  updated_at: string;
}

/**
 * Extract variables from prompt text in the format ${variableName}
 */
export function extractVariables(text: string): string[] {
  const matches = text.match(/\$\{([^}]+)\}/g);
  if (!matches) return [];
  
  return matches.map(match => match.slice(2, -1)); // Remove ${ and }
}

/**
 * Extract tags from prompt text in the format <TagName>...</TagName>
 */
export function extractTags(text: string): string[] {
  const matches = text.match(/<([A-Za-z][A-Za-z0-9_]*?)>/g);
  if (!matches) return [];

  return matches.map(match => match.slice(1, -1)); // Remove < and >
}

/**
 * Check if all required variables are present in the text
 */
export function validateRequiredVariables(text: string, requiredVariables: string[]): {
  isValid: boolean;
  missingVariables: string[];
} {
  const usedVariables = extractVariables(text);
  const missingVariables = requiredVariables.filter(
    variable => !usedVariables.includes(variable)
  );
  
  return {
    isValid: missingVariables.length === 0,
    missingVariables
  };
}

/**
 * Check if all required tags are present in the text
 */
export function validateRequiredTags(text: string, requiredTags: string[]): {
  isValid: boolean;
  missingTags: string[];
} {
  const usedTags = extractTags(text);
  const missingTags = requiredTags.filter(
    tag => !usedTags.includes(tag)
  );

  return {
    isValid: missingTags.length === 0,
    missingTags
  };
}

/**
 * Process conditional tag blocks based on provided tag parameters
 * Include <TagName>content</TagName> blocks only if tagName is in tagParams
 */
export function processConditionalTags(
  text: string,
  tagParams: Record<string, any>
): string {
  let processedText = text;

  // Find all tag blocks in format <TagName>content</TagName>
  const tagBlockRegex = /<([A-Za-z][A-Za-z0-9_]*?)>([\s\S]*?)<\/\1>/g;

  processedText = processedText.replace(tagBlockRegex, (match, tagName, content) => {
    // Include the content if the tag parameter is provided and truthy
    if (tagParams[tagName]) {
      return content;
    }
    // Remove the entire block if tag parameter is not provided
    return '';
  });

  return processedText;
}