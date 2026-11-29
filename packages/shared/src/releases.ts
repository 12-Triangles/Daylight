// The `releases` Remote Config parameter: every published board version and its changelog,
// newest first. The board lists each entry newer than its own build, so notes from a skipped
// update are still shown with the next one.
import { z } from 'zod';

export const release = z.object({
  version: z.string().regex(/^\d+(\.\d+)*$/),
  notes: z.array(z.string().min(1)).min(1),
});
export const releases = z.array(release);

export type Release = z.infer<typeof release>;
