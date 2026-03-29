export const metadata = {
  title: 'Three.js Game Component Demo',
  description: 'Demo host for a reusable Three.js game component'
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          fontFamily: 'Georgia, Times New Roman, serif',
          background: '#000000',
          color: 'white',
          letterSpacing: '0.01em'
        }}
      >
        {children}
      </body>
    </html>
  );
}
