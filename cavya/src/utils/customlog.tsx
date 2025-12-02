// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function customLog(...args: any[]): void {
  if (process.env.NODE_ENV === "development") {
    console.log(...args);
  }
}
