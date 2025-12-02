// Fixed getIp function
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function getIp(req: any): string | null {
  // First try with lowercase headers (as shown in your logs)
  const xForwardedFor =
    req.headers.get("x-forwarded-for") || req.headers.get("X-Forwarded-For");

  if (typeof xForwardedFor === "string") {
    return xForwardedFor.split(",")[0].trim();
  } else if (Array.isArray(xForwardedFor) && xForwardedFor.length > 0) {
    // Handle case where header might be an array
    return xForwardedFor[0].split(",")[0].trim();
  }

  return req.socket?.remoteAddress ?? null;
}
