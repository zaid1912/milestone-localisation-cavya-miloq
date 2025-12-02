export default function filterDocTypesFromPrompt(
  document_type_description: string,
  prompt: string
): string {
  try {
    // Extract the EXTRACTION_CRITERIA section
    const criteriaRegex =
      /<EXTRACTION_CRITERIA>([\s\S]*?)<\/EXTRACTION_CRITERIA>/;
    const match = prompt.match(criteriaRegex);

    if (!match) {
      throw new Error("<EXTRACTION_CRITERIA> section not found in prompt.");
    }

    // Create the updated EXTRACTION_CRITERIA section with just the description
    const updatedExtractionCriteria = `<EXTRACTION_CRITERIA>Extract the following terms based on document type:${document_type_description}</EXTRACTION_CRITERIA>`;

    // Replace the original EXTRACTION_CRITERIA with the updated one
    return prompt.replace(criteriaRegex, updatedExtractionCriteria);
  } catch (error) {
    // Re-throw with more context if needed
    if (error instanceof Error) {
      throw error;
    } else {
      throw new Error(`Error in filterDocTypesFromPrompt: ${error}`);
    }
  }
}
