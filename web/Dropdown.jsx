import { useCallback, useState } from 'react';
import * as Menu from '@radix-ui/react-dropdown-menu';
import { Check, ChevronDown } from 'lucide-react';

export function Dropdown({
  items, label, icon: Icon, name, value, defaultValue = '', onValueChange,
  onAction, disabled, arrowOnly = false, triggerClassName = '', align = 'end',
  open, onOpenChange, keepFocusOnOpen, onMenuPointerEnter, onMenuPointerLeave,
}) {
  const [localValue, setLocalValue] = useState(defaultValue);
  const [portal, setPortal] = useState(null);
  const triggerRef = useCallback((node) => {
    if (node) setPortal(node.closest('dialog'));
  }, []);
  const selected = value ?? localValue;
  const changeValue = (next) => {
    if (value === undefined) setLocalValue(next);
    onValueChange?.(next);
  };
  return (
    <Menu.Root modal={false} open={open} onOpenChange={onOpenChange}>
      <Menu.Trigger aria-label={label} ref={triggerRef} disabled={disabled}
        className={'select-trigger ' + triggerClassName}>
        {Icon ? <Icon size={15} aria-hidden="true" /> : null}
        {!arrowOnly ? <span className="select-value" data-placeholder={!selected || undefined}>
          {items.find((item) => item.value === selected)?.text || '请选择'}
        </span> : null}
        <ChevronDown size={14} aria-hidden="true" />
      </Menu.Trigger>
      {name ? <input type="hidden" name={name} value={selected} disabled={disabled} /> : null}
      <Menu.Portal container={portal || undefined}>
        <Menu.Content className="select-menu" align={align} sideOffset={6} collisionPadding={8}
          onOpenAutoFocus={keepFocusOnOpen ? (event) => event.preventDefault() : undefined}
          onPointerEnter={onMenuPointerEnter} onPointerLeave={onMenuPointerLeave}>
          {onAction ? items.map(({ value: id, text, icon: ItemIcon, current }) => (
            <Menu.Item key={id} className="select-item" onSelect={() => onAction(id)}
              aria-current={current ? 'page' : undefined}>
              {ItemIcon ? <ItemIcon size={16} aria-hidden="true" /> : null}
              {text}
            </Menu.Item>
          )) : (
            <Menu.RadioGroup value={selected} onValueChange={changeValue}>
              {items.map(({ value: id, text }) => (
                <Menu.RadioItem key={id} className="select-item" value={id}>
                  <span>{text}</span>
                  <Menu.ItemIndicator className="select-tick"><Check size={14} /></Menu.ItemIndicator>
                </Menu.RadioItem>
              ))}
            </Menu.RadioGroup>
          )}
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}
