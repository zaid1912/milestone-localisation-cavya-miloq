import { encryptText, safeDecrypt } from './crypto.util';

const enc = (v: string | null | undefined, k: string) =>
  v == null ? v : encryptText(v, k);
const dec = (v: string | null | undefined, k: string) => safeDecrypt(v, k);

export const encryptSegment = <T extends Record<string, any>>(
  r: T,
  uid: string,
): T => ({
  ...r,
  sourceText: enc(r.sourceText, uid),
  targetText: enc(r.targetText, uid),
});

export const decryptSegment = <T extends Record<string, any>>(
  r: T,
  uid: string,
): T => ({
  ...r,
  sourceText: dec(r.sourceText, uid),
  targetText: dec(r.targetText, uid),
});

// QACheck (table qa_checks) — Prisma camelCase fields
export const encryptQACheck = <T extends Record<string, any>>(
  r: T,
  uid: string,
): T => ({
  ...r,
  description: enc(r.description, uid),
  sourceText: enc(r.sourceText, uid),
  targetText: enc(r.targetText, uid),
  expectedValue: enc(r.expectedValue, uid),
  actualValue: enc(r.actualValue, uid),
});

export const decryptQACheck = <T extends Record<string, any>>(
  r: T,
  uid: string,
): T => ({
  ...r,
  description: dec(r.description, uid),
  sourceText: dec(r.sourceText, uid),
  targetText: dec(r.targetText, uid),
  expectedValue: dec(r.expectedValue, uid),
  actualValue: dec(r.actualValue, uid),
});

// CrossFileConsistencyCheck — same logical fields as QACheck
export const encryptConsistencyCheck = encryptQACheck;
export const decryptConsistencyCheck = decryptQACheck;

// file_based_qa_checks — snake_case fields per the Prisma model
export const encryptFileBasedCheck = <T extends Record<string, any>>(
  r: T,
  uid: string,
): T => ({
  ...r,
  description: enc(r.description, uid),
  source_text: enc(r.source_text, uid),
  target_text: enc(r.target_text, uid),
  expected_value: enc(r.expected_value, uid),
  actual_value: enc(r.actual_value, uid),
});

export const decryptFileBasedCheck = <T extends Record<string, any>>(
  r: T,
  uid: string,
): T => ({
  ...r,
  description: dec(r.description, uid),
  source_text: dec(r.source_text, uid),
  target_text: dec(r.target_text, uid),
  expected_value: dec(r.expected_value, uid),
  actual_value: dec(r.actual_value, uid),
});

// Comments (check_comments + file_based_check_comments)
export const encryptComment = <T extends Record<string, any>>(
  r: T,
  uid: string,
): T => ({
  ...r,
  content: enc(r.content, uid),
});

export const decryptComment = <T extends Record<string, any>>(
  r: T,
  uid: string,
): T => ({
  ...r,
  content: dec(r.content, uid),
});

// Project (table projects)
export const encryptProject = <T extends Record<string, any>>(
  r: T,
  uid: string,
): T => ({
  ...r,
  clientName: enc(r.clientName, uid),
  projectInstructions: enc(r.projectInstructions, uid),
  description: enc(r.description, uid),
});

export const decryptProject = <T extends Record<string, any>>(
  r: T,
  uid: string,
): T => ({
  ...r,
  clientName: dec(r.clientName, uid),
  projectInstructions: dec(r.projectInstructions, uid),
  description: dec(r.description, uid),
});

// Client (table clients) — encrypts the `name` column. Key is the owner's
// userId (every client row has a userId).
export const encryptClient = <T extends Record<string, any>>(
  r: T,
  uid: string,
): T => ({
  ...r,
  name: enc(r.name, uid),
});

export const decryptClient = <T extends Record<string, any>>(
  r: T,
  uid: string,
): T => ({
  ...r,
  name: dec(r.name, uid),
});
