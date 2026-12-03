export const campMailOutgoingBucket = "camp-mail-outgoing";
export const maxCampMailInlineBytes = 3 * 1024 * 1024;
export const maxCampMailAttachmentBytes = 25_000_000;
export const maxCampMailAttachments = 5;
// Once the attachment is encoded, some recipient servers with 25 MB message limits may refuse it.
export const campMailLargeDeliveryWarningBytes = 18_000_000;
export const campMailFileTypes = {
  pdf: "application/pdf",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  txt: "text/plain",
  csv: "text/csv",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
} as const;
export const campMailAttachmentAccept = Object.keys(campMailFileTypes).map(ext=>"."+ext).join(",");
export const campMailAttachmentGuide = "PDF, JPG, PNG, TXT, CSV, DOCX or XLSX. Up to 5 files, 25 MB total.";

export function campMailContentType(filename:string):string|null {
  if(!filename||filename.length>120||filename!==filename.trim()||/[\p{Cc}\p{Cf}\\/:*?"<>|]/u.test(filename)||filename.startsWith("."))return null;
  const extension=filename.includes(".")?filename.split(".").at(-1)?.toLowerCase():undefined;
  return extension&&Object.hasOwn(campMailFileTypes,extension)?campMailFileTypes[extension as keyof typeof campMailFileTypes]:null;
}
export function campMailFileError(files:readonly {name:string;size:number}[]):string|null {
  if(files.length>maxCampMailAttachments)return "Choose up to 5 files.";
  if(files.some(file=>!campMailContentType(file.name)))return "Use a supported file type and a filename under 121 characters.";
  if(files.some(file=>!Number.isSafeInteger(file.size)||file.size<=0))return "Empty files cannot be attached.";
  if(files.reduce((total,file)=>total+file.size,0)>maxCampMailAttachmentBytes)return "Attachments must total 25 MB or less.";
  return null;
}
