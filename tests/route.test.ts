import { describe, expect, it } from 'vitest';
import { fitHost } from '@/lib/route';

describe('fitHost', () => {
  it('leaves short hosts alone', () => {
    expect(fitHost('reddit.com', 16)).toBe('reddit.com');
  });
  it('drops subdomains before cutting', () => {
    expect(fitHost('forums.bunsenlabs.org', 16)).toBe('bunsenlabs.org');
  });
  it('cuts a long two-label host with an ellipsis', () => {
    expect(fitHost('averyveryverylongname.example', 16)).toBe('averyveryverylo…');
  });
});
