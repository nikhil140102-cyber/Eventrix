import './globals.css';

export const metadata = { title: 'Eventrix', description: 'Event registration, portal and event-day tools' };

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
