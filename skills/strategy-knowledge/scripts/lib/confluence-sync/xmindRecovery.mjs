export const evaluateRedownload = ({ sourceSha256, downloadedSha256 }) => (
  sourceSha256 === downloadedSha256
    ? { disposition: 'unchanged-corrupt', retry_conversion: false }
    : { disposition: 'changed', retry_conversion: true }
)
