import { Select } from "@animate-ui/react/primitives/base-ui/select";
import { Icon } from "./Icon";

type Props<Value extends string> = {
  /** What is chosen here, for screen readers. */
  label: string;
  value: Value;
  options: readonly (readonly [value: Value, name: string])[];
  onChange: (value: Value) => void;
  className?: string;
};

/** A button that opens a short list. */
export function Choice<Value extends string>(props: Props<Value>) {
  const { label, value, options, onChange, className = "pick" } = props;
  return (
    <Select.Root
      items={Object.fromEntries(options)}
      value={value}
      onValueChange={(next) => {
        if (next !== null && next !== value) onChange(next);
      }}
      modal={false}
    >
      <Select.Trigger className={className} aria-label={label}>
        <Select.Value />
        <Icon name="chevron-down" size={15} />
      </Select.Trigger>
      <Select.Portal>
        <Select.Positioner
          className="menu-place"
          align="start"
          sideOffset={6}
          alignItemWithTrigger={false}
        >
          <Select.Popup className="menu">
            <Select.List className="menu-list">
              {options.map(([key, name]) => (
                <Select.Item key={key} value={key} className="menu-item">
                  <Select.ItemText>{name}</Select.ItemText>
                  <Select.ItemIndicator className="menu-check">
                    <Icon name="check" size={16} width={2.25} />
                  </Select.ItemIndicator>
                </Select.Item>
              ))}
            </Select.List>
          </Select.Popup>
        </Select.Positioner>
      </Select.Portal>
    </Select.Root>
  );
}
