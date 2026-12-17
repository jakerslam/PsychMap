// Conservative screening, not a clinical classifier or a substitute for owner review.
export function classifyPersonalText(text:string):"sensitive"|"highly_sensitive" {
  if (/\b(?:clinical notes|medical record|patient diagnosis|medication records|psychological assessment report)\b/i.test(text))
    throw Object.assign(new Error("Professional and clinical records are outside this workspace"),{statusCode:400});
  return /\b(?:mental health|trauma|suicidal|depression|diagnosed|therapy|sexual history)\b/i.test(text)
    ?"highly_sensitive":"sensitive";
}
