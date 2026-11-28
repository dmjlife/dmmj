/** @type {import('next').NextConfig} */
const nextConfig = {
  // Keep native/Node-heavy server deps out of the server bundle: `pg` needs
  // dynamic requires, the AWS SDK and the Realtime server SDK resolve
  // node-specific code paths.
  serverExternalPackages: [
    'pg',
    'files-sdk',
    '@aws-sdk/client-s3',
    '@aws-sdk/s3-request-presigner',
    '@neon/realtime',
    '@neon/auth',
  ],
}

export default nextConfig