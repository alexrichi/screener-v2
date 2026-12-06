import type { ReleaseSection } from '../lib/releaseNotes';
import { Button } from '../ui/primitives';
import { Modal } from '../ui/overlays';

interface Props {
  open: boolean;
  sections: ReleaseSection[];
  onClose: () => void;
  onDisable: () => void;
}

export function WhatsNewDialog({ open, sections, onClose, onDisable }: Props) {
  return (
    <Modal
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      title="What's New"
      description={sections[0] ? `Screener ${sections[0].version}` : undefined}
      className="w-[min(92vw,620px)]"
      footer={
        <>
          <Button variant="ghost" onClick={onDisable}>
            Don't show these in the future
          </Button>
          <Button variant="primary" onClick={onClose}>
            Get started
          </Button>
        </>
      }
    >
      <div className="grid gap-4">
        {sections.map((section) => (
          <section key={section.version} className="grid gap-1.5">
            <h3 className="text-[12px] font-semibold text-foreground">
              Version {section.version}
            </h3>
            <p className="whitespace-pre-wrap text-[12px] leading-5 text-muted-foreground">
              {section.body}
            </p>
          </section>
        ))}
      </div>
    </Modal>
  );
}
