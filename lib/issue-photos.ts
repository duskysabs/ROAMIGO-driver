export const ISSUE_PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];
export const MAX_ISSUE_PHOTOS = 3;
export const MAX_ISSUE_PHOTO_BYTES = 1024 * 1024;
export const MAX_ISSUE_UPLOAD_BYTES = MAX_ISSUE_PHOTOS * MAX_ISSUE_PHOTO_BYTES + 16 * 1024;

export function issuePhotoHref(turnaroundId: string, photoId: string) {
  return `/api/driver/${turnaroundId}/issue-photos/${photoId}`;
}
