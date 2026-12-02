import './globals.css';
import ConfirmGuard from '@/components/ConfirmGuard.js';
import CardFold from '@/components/CardFold.js';

export const metadata = { title: 'Eventrix', description: 'Event registration, portal and event-day tools' };
export const viewport = { themeColor: '#4f46e5' };

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}<ConfirmGuard /><CardFold /></body>
    </html>
  );
}
