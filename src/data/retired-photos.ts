/* --------------------------------------------------------------------------
 * PHOTOGRAPHS OF WORK THE COMPANY NO LONGER DOES.
 *
 * Owner, 12 Sep 2026: "No bird work, drop it." GUARDRAILS.md §8.
 *
 * Sixteen gallery images are bird work: thirteen whose own alt text says so,
 * and three (g27714, g27716, g27731) whose alt says only "exclusion" or
 * "commercial work" but which, looked at one by one, are the same netting job
 * at the same store entrance with the same lift. A filter on the word "bird"
 * would have missed all three, which is why this is a list of files and not a
 * pattern.
 *
 * gallery.ts removes these from `gallery` itself, so /gallery/, the service
 * pages that attach a gallery section (the commercial service among them) and
 * /es/galeria/ all read one list. The files stay in public/ — deleting an
 * image is the owner's call, not a build's.
 * ------------------------------------------------------------------------ */
export const BIRD_WORK_IMAGES = new Set<string>([
  '/img/gallery/concrete-ledge-commercial-building-targeted-bird-whatcom-county-wa.jpg',
  '/img/gallery/jcb-scissor-lift-positioned-bird-exclusion-whatcom-county-wa.jpg',
  '/img/gallery/jcb-scissor-lift-set-pest-exclusion-whatcom-county-wa.jpg',
  '/img/gallery/bird-exclusion-netting-installed-opening-commercial-whatcom-county-wa.jpg',
  /* Found 21 Sep 2026 by the photo-label audit: filed as exclusion mesh over a
     stucco gap, and actually commercial bird netting on a ceiling beam. Bird
     work is retired, so it goes with the rest of that job rather than being
     relabeled. */
  '/img/gallery/exclusion-mesh-installed-gap-stucco-wall-whatcom-county-wa.jpg',
  '/img/gallery/technician-jcb-scissor-lift-performing-commercial-whatcom-county-wa.jpg',
  '/img/gallery/technician-scissor-lift-performing-commercial-exclusion-whatcom-county-wa.jpg',
  '/img/gallery/installing-bird-exclusion-netting-tension-cables-whatcom-county-wa.jpg',
  '/img/gallery/crew-performing-bird-exclusion-scissor-lift-whatcom-county-wa.jpg',
  '/img/gallery/bird-exclusion-netting-installed-commercial-buildings-whatcom-county-wa.jpg',
  '/img/gallery/technicians-scissor-lift-installing-bird-exclusion-whatcom-county-wa.jpg',
  '/img/gallery/bird-exclusion-netting-installed-arched-ceiling-whatcom-county-wa.jpg',
  '/img/gallery/technician-scissor-lift-installing-bird-exclusion-whatcom-county-wa.jpg',
  '/img/gallery/technician-lift-installing-bird-netting-windowed-whatcom-county-wa.jpg',
  '/img/gallery/bird-exclusion-netting-installed-commercial-buildings-whatcom-county-wa-2.jpg',
  '/img/gallery/bird-exclusion-netting-installed-commercial-corridor-whatcom-county-wa.jpg',
  '/img/gallery/technicians-lift-performing-commercial-bird-exclusion-whatcom-county-wa.jpg',
]);
