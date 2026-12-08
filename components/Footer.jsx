// components/Footer.jsx
import React, { useState } from 'react';
import { Shield, Github, ChevronDown, ChevronUp } from 'lucide-react';

export default function Footer() {
  const [showAbout, setShowAbout] = useState(false);

  return (
    <footer
      style={{
        marginTop: '3.25rem',
        paddingTop: '1.35rem',
        paddingBottom: '2rem',
        borderTop: '1px solid var(--border-subtle)',
        textAlign: 'center',
        color: 'var(--text-secondary)'
      }}
      aria-label="Application Credits and Footer"
    >
      <div style={{ maxWidth: '760px', margin: '0 auto', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.45rem' }}>
        <p
          style={{
            fontSize: '0.88rem',
            fontWeight: 600,
            color: 'var(--text-primary)',
            margin: 0
          }}
        >
          Developed by Mawutorwu Klu and Skythen Therlonge.
        </p>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', flexWrap: 'wrap', gap: '0.75rem', fontSize: '0.76rem', color: 'var(--text-muted)' }}>
          <span>Catalog &amp; artwork: AniList, MyAnimeList (Jikan v4), Trace.moe.</span>
          <button
            type="button"
            aria-expanded={showAbout}
            aria-controls="footer-about-disclosure"
            onClick={() => setShowAbout(prev => !prev)}
            className="btn btn-ghost"
            style={{ fontSize: '0.74rem', padding: '0.18rem 0.5rem', color: 'var(--accent-cyan)' }}
          >
            <span>About</span>
            {showAbout ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
          </button>
        </div>

        {showAbout && (
          <div
            id="footer-about-disclosure"
            className="fade-in"
            style={{
              marginTop: '0.5rem',
              padding: '0.85rem 1rem',
              maxWidth: '620px',
              background: 'var(--bg-card)',
              border: '1px solid var(--border-subtle)',
              borderRadius: 'var(--radius-md)',
              fontSize: '0.76rem',
              color: 'var(--text-secondary)',
              lineHeight: 1.5
            }}
          >
            <p style={{ margin: '0 0 0.5rem' }}>
              AniRecall &mdash; Anime Memory Archive. Built with Next.js 14, React 18, and grounded catalog verification via AniList GraphQL, MyAnimeList (Jikan v4), and Trace.moe.
              Anime artwork and catalog records remain the intellectual property of their respective creators and production committees.
            </p>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '1rem', flexWrap: 'wrap' }}>
              <a
                href="https://github.com/mawu-stack/anirecall"
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  color: 'var(--accent-cyan)',
                  textDecoration: 'none',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.3rem',
                  fontWeight: 500
                }}
              >
                <Github size={13} />
                GitHub Repository
              </a>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem', color: 'var(--text-muted)' }}>
                <Shield size={13} color="var(--success-text)" />
                Zero Tracking &bull; Local Storage Only
              </span>
            </div>
          </div>
        )}
      </div>
    </footer>
  );
}
