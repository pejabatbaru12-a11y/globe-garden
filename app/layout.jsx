import './globals.css';

export const metadata = {
  title: 'globe.garden — tv + radio dunia',
  description:
    'Peta dunia 3D untuk menjelajah radio dan TV dari seluruh negara. Hijau aktif, merah mati. Sumber gratis: radio-browser & iptv-org.',
};

export default function RootLayout({ children }) {
  return (
    <html lang="id">
      <body>{children}</body>
    </html>
  );
}
