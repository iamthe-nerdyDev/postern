import { cx } from "@/utils/cx";
import chillingSvg from "../assets/doodles/chilling.svg?raw";
import sittingReadingSvg from "../assets/doodles/sitting-reading.svg?raw";
import readingSideSvg from "../assets/doodles/reading-side.svg?raw";
import clumsySvg from "../assets/doodles/clumsy.svg?raw";
import unboxingSvg from "../assets/doodles/unboxing.svg?raw";
import sittingSvg from "../assets/doodles/sitting.svg?raw";
import strollingSvg from "../assets/doodles/strolling.svg?raw";
import doggieSvg from "../assets/doodles/Doggie.svg?raw";
import selfieSvg from "../assets/doodles/selfie.svg?raw";
import lovingSvg from "../assets/doodles/loving.svg?raw";
import plantSvg from "../assets/doodles/plant.svg?raw";

export type EmptyIllustrationVariant =
  | "inbox"
  | "mail"
  | "search"
  | "trash"
  | "archive"
  | "drafts"
  | "scheduled"
  | "contacts"
  | "passkey"
  | "starred";

function prepareDoodle(raw: string): string {
  return raw
    .replace(/<\?xml[^>]*\?>/g, "")
    .replace(/<title>[\s\S]*?<\/title>/g, "")
    .replace(/<desc>[\s\S]*?<\/desc>/g, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/fill="#000000"/gi, 'fill="currentColor"');
}

const DOODLES: Record<EmptyIllustrationVariant, string> = {
  inbox: prepareDoodle(chillingSvg),
  mail: prepareDoodle(sittingReadingSvg),
  search: prepareDoodle(readingSideSvg),
  trash: prepareDoodle(clumsySvg),
  archive: prepareDoodle(unboxingSvg),
  drafts: prepareDoodle(sittingSvg),
  scheduled: prepareDoodle(strollingSvg),
  contacts: prepareDoodle(doggieSvg),
  passkey: prepareDoodle(selfieSvg),
  starred: prepareDoodle(lovingSvg),
};

export function EmptyIllustration({
  variant,
  className,
}: {
  variant: EmptyIllustrationVariant;
  className?: string;
}) {
  return (
    <span
      className={cx(
        "doodle-illustration block size-55 shrink-0 select-none text-text-primary",
        className,
      )}
      aria-hidden="true"
      role="presentation"
      dangerouslySetInnerHTML={{ __html: DOODLES[variant] }}
    />
  );
}

const LOGIN_DOODLE = prepareDoodle(plantSvg);

export function LoginIllustration({ className }: { className?: string }) {
  return (
    <span
      className={cx(
        "doodle-illustration block aspect-[4/3] w-full max-w-[380px] select-none text-text-primary",
        className,
      )}
      aria-hidden="true"
      role="presentation"
      dangerouslySetInnerHTML={{ __html: LOGIN_DOODLE }}
    />
  );
}
