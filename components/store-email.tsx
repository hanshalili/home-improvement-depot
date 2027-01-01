/** The store's email address. Where there is no room for all of it, it goes onto a second line between its words. The span keeps it in one piece where a link is laid out as a row. */
export function StoreEmail({ subject }: { subject?: string }) {
  return <a href={`mailto:hello@thehomeimprovementdepot.com${subject ? `?subject=${encodeURIComponent(subject)}` : ''}`}><span>hello@<wbr/>thehome<wbr/>improvementdepot.com</span></a>;
}
