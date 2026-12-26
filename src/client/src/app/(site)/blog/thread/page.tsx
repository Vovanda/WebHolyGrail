import { permanentRedirect } from 'next/navigation';

/**
 * /blog/thread -> 308 на канонический каталог серий /blog/threads.
 */
export default function ThreadIndexRedirect() {
  permanentRedirect('/blog/threads');
}
