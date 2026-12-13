export type SampleKind = 'outfit' | 'single' | 'shop';

export interface Sample {
  id: string; // Unsplash photo id
  label: string;
  filename: string;
  kind: SampleKind;
}

export const SCAN_SAMPLES: Sample[] = [
  { id: 'photo-1617137968427-85924c800a22', label: 'Navy suit outfit', filename: 'sample-navy-suit-white-shirt-outfit.jpg', kind: 'outfit' },
  { id: 'photo-1638247025967-b4e38f787b76', label: 'Jacket & jeans outfit', filename: 'sample-brown-jacket-blue-jeans-outfit.jpg', kind: 'outfit' },
  { id: 'photo-1576566588028-4147f3842f27', label: 'Graphic tee', filename: 'sample-graphic-tee.jpg', kind: 'single' },
  { id: 'photo-1584370848010-d7fe6bc767ec', label: 'Light-wash jeans', filename: 'sample-light-blue-jeans.jpg', kind: 'single' },
];

export const SHOP_SAMPLES: Sample[] = [
  { id: 'photo-1618354691373-d851c5c3a990', label: 'Black crew-neck tee', filename: 'sample-black-crew-neck-tee.jpg', kind: 'shop' },
  { id: 'photo-1594633312681-425c7b97ccd1', label: 'Pink joggers', filename: 'sample-pink-joggers.jpg', kind: 'shop' },
  { id: 'photo-1600185365483-26d7a4cc7519', label: 'White running sneakers', filename: 'sample-white-running-sneakers.jpg', kind: 'shop' },
];

export function sampleUrl(id: string, width = 900): string {
  return `https://images.unsplash.com/${id}?auto=format&fit=crop&w=${width}&q=80`;
}

/** Download a sample photo and wrap it in a File whose name carries the garment hint. */
export async function fetchSample(sample: Sample): Promise<File> {
  const res = await fetch(sampleUrl(sample.id));
  if (!res.ok) throw new Error('Could not download the sample photo');
  const blob = await res.blob();
  return new File([blob], sample.filename, { type: 'image/jpeg' });
}

/** Wrap a (possibly downscaled) Blob as a File, keeping the original name as a hint. */
export function toUploadFile(blob: Blob, original: File): File {
  if (blob instanceof File) return blob;
  const base = original.name.replace(/\.[^.]+$/, '') || 'upload';
  return new File([blob], `${base}.jpg`, { type: blob.type || 'image/jpeg' });
}

export const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
