// Contract v4: data_id uses letters, digits, "_" and "-", starts with alphanumeric,
// max 100 chars. The "artifact_" prefix required by contract v3 is gone.
export const DATA_ID_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{1,99}$/;

export function isDataId(v: string): boolean {
  return DATA_ID_RE.test(v);
}
