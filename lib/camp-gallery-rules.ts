export type GalleryMediaType = "photo" | "video";

export const MAX_GALLERY_PHOTO_BYTES = 10 * 1024 * 1024;
export const MAX_GALLERY_VIDEO_BYTES = 45 * 1024 * 1024;
export const GALLERY_MIMES = new Set([
  "image/jpeg","image/png","image/webp",
  "video/mp4","video/webm","video/quicktime",
]);
export function validGalleryUpload(mime: string, bytes: number): boolean {
  const max = mime.startsWith("image/") ? MAX_GALLERY_PHOTO_BYTES : MAX_GALLERY_VIDEO_BYTES;
  return GALLERY_MIMES.has(mime) && Number.isInteger(bytes) && bytes>0 && bytes<=max;
}
export function canPublishGalleryMedia(media:{
  media_type:GalleryMediaType; upload_complete:boolean;
  consent_confirmed:boolean;alt_text:string;
}):boolean {
  return media.upload_complete && media.consent_confirmed &&
    (media.media_type!=="photo" || media.alt_text.trim().length>=5);
}
export function orderGalleryItems<T extends {sort_order:number;id:string}>(items:T[]):T[] {
  return [...items].sort((a,b)=>a.sort_order-b.sort_order || a.id.localeCompare(b.id));
}

export function galleryPhotoBatch<T extends {
  id:string; album_id:string; media_type:GalleryMediaType;
  media_url?:string|null; upload_complete:boolean; is_published:boolean;
}>(items:T[],albumId:string, selectedIds:ReadonlySet<string>,
  draftFor:(item:T)=>{caption:string;alt_text:string}) {
  return items.flatMap(item=>{
    if(item.album_id!==albumId || item.media_type!=="photo" || item.is_published ||
      !item.media_url || !selectedIds.has(item.id))return [];
    const draft=draftFor(item);
    const values={id:item.id,media_type:item.media_type,caption:draft.caption.trim(),
      alt_text:draft.alt_text.trim(),consent_confirmed:true,is_published:true};
    return canPublishGalleryMedia({...values,upload_complete:item.upload_complete})?[values]:[];
  });
}
