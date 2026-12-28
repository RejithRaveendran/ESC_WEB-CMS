import { MediaLibrary } from '../components/MediaLibrary';
import { PageHeader } from '../components/ui';

export function MediaPage() {
  return (
    <>
      <PageHeader title="Media library" eyebrow="Shared" description="Images, videos and PDFs for both websites. Add a description to every image for accessibility and SEO." />
      <MediaLibrary />
    </>
  );
}
