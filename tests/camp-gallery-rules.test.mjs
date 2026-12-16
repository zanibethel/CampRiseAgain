import assert from "node:assert/strict";
import test from "node:test";
import {
  validGalleryUpload, canPublishGalleryMedia, orderGalleryItems, galleryPhotoBatch,
  MAX_GALLERY_PHOTO_BYTES, MAX_GALLERY_VIDEO_BYTES,
} from "../lib/camp-gallery-rules.ts";

test("gallery supports web photos and videos within safe upload limits",()=>{
  assert.equal(validGalleryUpload("image/jpeg",MAX_GALLERY_PHOTO_BYTES),true);
  assert.equal(validGalleryUpload("image/jpeg",MAX_GALLERY_PHOTO_BYTES+1),false);
  assert.equal(validGalleryUpload("video/mp4",MAX_GALLERY_VIDEO_BYTES),true);
  assert.equal(validGalleryUpload("video/quicktime",1024),true);
  assert.equal(validGalleryUpload("video/webm",MAX_GALLERY_VIDEO_BYTES+1),false);
  assert.equal(validGalleryUpload("application/javascript",50),false);
  assert.equal(validGalleryUpload("video/mp4",0),false);
});

test("unapproved media never becomes publicly publishable",()=>{
  const photo={media_type:"photo",upload_complete:true,
    consent_confirmed:true,alt_text:"Campers enjoying an outdoor activity"};
  assert.equal(canPublishGalleryMedia(photo),true);
  assert.equal(canPublishGalleryMedia({...photo,consent_confirmed:false}),false);
  assert.equal(canPublishGalleryMedia({...photo,upload_complete:false}),false);
  assert.equal(canPublishGalleryMedia({...photo,alt_text:""}),true);
  assert.equal(canPublishGalleryMedia({...photo,media_type:"video",alt_text:""}),true);
});

test("album media ordering is deterministic and does not mutate the original array",()=>{
  const data=[{id:"b",sort_order:20},{id:"a",sort_order:10}];
  const sorted=orderGalleryItems(data);
  assert.deepEqual(sorted.map(x=>x.id),["a","b"]);
  assert.equal(data[0].id,"b");
});

test("batch approval includes only selected, previewable private photos with optional descriptions in the current album",()=>{
  const row={id:"one",album_id:"fall",media_type:"photo",media_url:"fixture",
    upload_complete:true,is_published:false,caption:" First photo ",alt_text:" Campfire at dusk "};
  const items=[row,{...row,id:"two"},{...row,id:"other",album_id:"spring"},
    {...row,id:"public",is_published:true},{...row,id:"video",media_type:"video"},
    {...row,id:"incomplete",upload_complete:false},{...row,id:"no-preview",media_url:null},
    {...row,id:"blank",alt_text:"   "},{...row,id:"unselected"}];
  const selected=new Set(items.slice(0,-1).map(x=>x.id));
  assert.deepEqual(galleryPhotoBatch(items,"fall",selected,x=>x).map(x=>x.id),["one","two","blank"]);
  assert.deepEqual(galleryPhotoBatch(items,"fall",new Set(["one"]),x=>x),[{
    id:"one",media_type:"photo",caption:"First photo",alt_text:"Campfire at dusk",
    consent_confirmed:true,is_published:true,
  }]);
  assert.equal(row.is_published,false);
});

test("45 photos without descriptions can be prepared without creating or widening album visibility",()=>{
  const items=Array.from({length:45},(_,i)=>({id:String(i),album_id:"fall",media_type:"photo",
    media_url:"fixture",upload_complete:true,is_published:false,caption:"",
    alt_text:""}));
  const batch=galleryPhotoBatch(items,"fall",new Set(items.map(x=>x.id)),x=>x);
  assert.equal(batch.length,45);
  assert.equal(batch.some(x=>"album_id" in x),false);
  assert.equal(items.some(x=>x.is_published),false);
});
