// Serial numbers are kept upper-case without spaces, like the server's serialNumberSchema.
export const cleanSerial = (s: string) => s.toUpperCase().replace(/\s+/g, "");
