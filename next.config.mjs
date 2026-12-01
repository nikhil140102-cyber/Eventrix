/** @type {import('next').NextConfig} */
const nextConfig = {
  // These packages must be loaded by Node at runtime, not bundled.
  serverExternalPackages: ['@electric-sql/pglite', 'pg', 'nodemailer', 'bcryptjs', 'exceljs'],
  // Spreadsheet imports are uploaded through server actions (files up to 5 MB).
  experimental: { serverActions: { bodySizeLimit: '6mb' } },
};

export default nextConfig;
