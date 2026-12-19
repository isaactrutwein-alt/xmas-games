import { useState } from 'react';
import { supabase } from '../supabase';

function compressSelfie(file) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const reader = new FileReader();

    reader.onload = () => {
      img.src = reader.result;
    };
    reader.onerror = () => reject(new Error('read_failed'));

    img.onload = () => {
      const size = 250;
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');

      const minSide = Math.min(img.width, img.height);
      const sx = (img.width - minSide) / 2;
      const sy = (img.height - minSide) / 2;

      ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
      resolve(canvas.toDataURL('image/jpeg', 0.7));
    };
    img.onerror = () => reject(new Error('decode_failed'));

    reader.readAsDataURL(file);
  });
}

export default function JoinPage() {
  const [name, setName] = useState('');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [processingPhoto, setProcessingPhoto] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [joined, setJoined] = useState(false);
  const [error, setError] = useState('');

  async function handleFileChange(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    setProcessingPhoto(true);
    try {
      const compressed = await compressSelfie(file);
      setAvatarUrl(compressed);
    } catch {
      setAvatarUrl('');
      setError('Could not process that photo. Try taking it again.');
    } finally {
      setProcessingPhoto(false);
    }
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    const trimmedName = name.trim();
    if (!trimmedName) {
      setError('Please enter your name.');
      return;
    }

    setSubmitting(true);
    try {
      const { error: insertError } = await supabase.from('players').insert({
        name: trimmedName,
        avatar_url: avatarUrl || null,
        score: 0,
      });

      if (insertError) {
        setError(insertError.message);
        return;
      }
      setJoined(true);
    } finally {
      setSubmitting(false);
    }
  }

  function resetForm() {
    setName('');
    setAvatarUrl('');
    setError('');
    setJoined(false);
  }

  if (joined) {
    return (
      <main style={{ padding: 24, textAlign: 'center', fontFamily: 'sans-serif' }}>
        <h1>You&apos;re in, {name.trim()}!</h1>
        <p>Look up at the TV—your name and selfie are on the board.</p>
        <button type="button" onClick={resetForm} style={{ padding: '10px 16px', marginTop: 12 }}>
          Register Another Player
        </button>
      </main>
    );
  }

  return (
    <main style={{ padding: 24, maxWidth: 420, margin: '0 auto', fontFamily: 'sans-serif' }}>
      <h1>Join the Trutwein Olympics</h1>
      <form onSubmit={handleSubmit} style={{ display: 'grid', gap: 16 }}>
        <label style={{ display: 'grid', gap: 6 }}>
          <span>Your Name</span>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Sam"
            required
            style={{ padding: 12, fontSize: 16 }}
          />
        </label>

        <label style={{ display: 'grid', gap: 6 }}>
          <span>Take a Selfie</span>
          <input
            type="file"
            accept="image/*"
            capture="user"
            onChange={handleFileChange}
          />
        </label>

        {processingPhoto && <p style={{ margin: 0 }}>Processing photo...</p>}

        {avatarUrl && (
          <img
            src={avatarUrl}
            alt="Selfie preview"
            style={{ width: 120, height: 120, borderRadius: '50%', objectFit: 'cover' }}
          />
        )}

        {error && <p style={{ color: 'crimson', margin: 0 }}>{error}</p>}

        <button
          type="submit"
          disabled={submitting || processingPhoto}
          style={{ padding: 14, fontSize: 16 }}
        >
          {submitting ? 'Joining...' : 'Join Game'}
        </button>
      </form>
    </main>
  );
}