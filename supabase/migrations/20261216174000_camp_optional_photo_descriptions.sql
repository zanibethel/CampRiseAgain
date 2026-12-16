-- Photo descriptions are optional. The independent release_requires_consent
-- constraint still requires upload completion and explicit publication consent.
set local lock_timeout = '5s';
alter table public.camp_rise_again_album_media
  drop constraint if exists photo_requires_alt;
