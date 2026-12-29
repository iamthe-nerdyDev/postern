export interface LabelColorOption {
  id: string;
  label: string;
  dot: string;
  chip: string;
}

export const LABEL_COLORS: LabelColorOption[] = [
  {
    id: "blue",
    label: "Blue",
    dot: "bg-status-blue-text",
    chip: "bg-status-blue-background text-status-blue-text",
  },
  {
    id: "cyan",
    label: "Cyan",
    dot: "bg-status-cyan-text",
    chip: "bg-status-cyan-background text-status-cyan-text",
  },
  {
    id: "green",
    label: "Green",
    dot: "bg-status-lime-text",
    chip: "bg-status-lime-background text-status-lime-text",
  },
  {
    id: "amber",
    label: "Amber",
    dot: "bg-status-yellow-text",
    chip: "bg-status-yellow-background text-status-yellow-text",
  },
  {
    id: "orange",
    label: "Orange",
    dot: "bg-status-orange-text",
    chip: "bg-status-orange-background text-status-orange-text",
  },
  {
    id: "red",
    label: "Red",
    dot: "bg-status-rose-text",
    chip: "bg-status-rose-background text-status-rose-text",
  },
  {
    id: "purple",
    label: "Purple",
    dot: "bg-status-purple-text",
    chip: "bg-status-purple-background text-status-purple-text",
  },
  {
    id: "gray",
    label: "Gray",
    dot: "bg-foreground-icon-tertiary",
    chip: "bg-background-secondary-default text-text-secondary",
  },
];

export function labelColor(color: string | undefined): LabelColorOption {
  return LABEL_COLORS.find((c) => c.id === color) ?? LABEL_COLORS[LABEL_COLORS.length - 1];
}
