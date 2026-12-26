import { permanentRedirect } from 'next/navigation';

/**
 * /blog/author -> 308 на канонический список авторов /blog/authors.
 */
export default function AuthorIndexRedirect() {
  permanentRedirect('/blog/authors');
}
