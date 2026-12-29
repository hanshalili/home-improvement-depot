import { EXAMPLE_LABEL } from '@/lib/store-settings';

/** Marks a stand-in for a fact the store has not given yet. Only the store's own people are ever sent one. */
export function ExampleTag() {
  return <em className="example-tag">{EXAMPLE_LABEL}</em>;
}
