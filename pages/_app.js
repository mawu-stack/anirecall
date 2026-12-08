// pages/_app.js
import Head from 'next/head';
import '../styles/globals.css';

export default function MyApp({ Component, pageProps }) {
  return (
    <>
      <Head>
        <title>AniRecall — Anime Memory Archive</title>
        <meta name="description" content="Recover fragments of anime memories: assemble clues, explore the archive, uncover sealed identities, and preserve discoveries." />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin="anonymous" />
        <link href="https://fonts.googleapis.com/css2?family=Instrument+Serif:ital@0;1&family=JetBrains+Mono:wght@500;700&family=Space+Grotesk:wght@400;500;600;700&display=swap" rel="stylesheet" />
        <link rel="icon" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='%23FF5A1F'><rect x='3' y='3' width='18' height='18' rx='3'/><circle cx='12' cy='12' r='4' fill='%23090B11'/></svg>" />
      </Head>
      <Component {...pageProps} />
    </>
  );
}
