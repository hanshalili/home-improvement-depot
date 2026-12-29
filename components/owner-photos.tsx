'use client';
import { useState } from 'react';
import { photoCanvas } from '@/lib/photo-canvas';

const PHOTO_EDGE = 1600;
export const MAX_PHOTOS = 12;

/** Makes the photo small, sends it, and gives back its address in the shop. */
async function sendPhoto(file: File): Promise<string> {
  const data = (await photoCanvas(file, PHOTO_EDGE)).toDataURL('image/jpeg', .86).split(',')[1];
  const response = await fetch('/api/admin/photos', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ data }) });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error);
  return result.path;
}

export function usePhotoUpload() {
  const [adding, setAdding] = useState(false);
  const [problem, setProblem] = useState('');
  async function upload(files: File[], done: (path: string) => void) {
    setAdding(true); setProblem('');
    try { for (const file of files) done(await sendPhoto(file)); }
    catch (error) { setProblem(error instanceof Error && error.message ? error.message : 'The photo could not be added. Please try again.'); }
    finally { setAdding(false); }
  }
  return { adding, problem, upload };
}
