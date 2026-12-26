import { permanentRedirect } from 'next/navigation';

/**
 * /blog/tag -> 308 на канонический список тем /blog/tags.
 */
export default function TagIndexRedirect() {
  permanentRedirect('/blog/tags');
}
