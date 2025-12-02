/**
 * Utility function to extract error messages from API responses
 * @param error - The error object from axios or other API calls
 * @param fallbackMessage - Default message if no specific error is found
 * @returns The extracted error message
 */
export function extractErrorMessage(
  error: any,
  fallbackMessage: string = "An error occurred",
): string {
  // Check for backend error message in response data
  if (error?.response?.data?.message) {
    return error.response.data.message;
  }

  // Check for alternative error field
  if (error?.response?.data?.error) {
    return error.response.data.error;
  }

  // Check for validation errors (array of error messages)
  if (
    error?.response?.data?.errors &&
    Array.isArray(error.response.data.errors)
  ) {
    return error.response.data.errors.join(", ");
  }

  // Check for single validation error
  if (error?.response?.data?.validationErrors) {
    return error.response.data.validationErrors;
  }

  // Check for generic error message
  if (error?.message) {
    return error.message;
  }

  // Check for status text
  if (error?.response?.statusText) {
    return error.response.statusText;
  }

  // Return fallback message
  return fallbackMessage;
}

/**
 * Utility function to extract detailed error information
 * @param error - The error object from axios or other API calls
 * @returns Object containing error message, status code, and other details
 */
export function extractErrorDetails(error: any) {
  return {
    message: extractErrorMessage(error),
    status: error?.response?.status,
    statusText: error?.response?.statusText,
    data: error?.response?.data,
    isNetworkError: !error?.response,
    isServerError: error?.response?.status >= 500,
    isClientError:
      error?.response?.status >= 400 && error?.response?.status < 500,
  };
}
