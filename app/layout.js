import './globals.css';

export const metadata = { title: 'Eventrix', description: 'Event registration, portal and event-day tools' };
export const viewport = { themeColor: '#4f46e5' };

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
