import { useCallback, useEffect, useId, useRef, useState } from 'react';
import * as SelectPrimitive from '@radix-ui/react-select';
import * as TabsPrimitive from '@radix-ui/react-tabs';
import { Check, ChevronDown, Trash2, X } from 'lucide-react';

export function Dot({ ready = false }) {
  return <i className={'dot' + (ready ? ' ready' : '')} />;
}
export function Button({ children, kind = 'secondary', ...props }) {
  return (
    <button className={'button ' + kind} {...props}>
      {children}
    </button>
  );
}
export function Switch({ checked, onCheckedChange, children }) {
  return (
    <button type="button" role="switch" aria-checked={checked}
      className="toggle-switch" onClick={() => onCheckedChange(!checked)}>
      <span className="toggle-switch-track" aria-hidden="true">
        <span className="toggle-switch-thumb" />
      </span>
      {children}
    </button>
  );
}
export function IconTile({ icon: Icon, color = 'green' }) {
  return (
    <span className={'icon-tile ' + color}>
      <Icon size={18} />
    </span>
  );
}
export function Status({ ready, children }) {
  return (
    <span className={'status' + (ready ? ' is-ready' : '')}>
      <Dot ready={ready} />
      {children}
    </span>
  );
}
export function Heading({ title, text, children }) {
  return (
    <div className="page-heading">
      <div>
        <h1>{title}</h1>
        <p>{text}</p>
      </div>
      {children}
    </div>
  );
}

export function Modal({ title, subtitle, close, children, wide = false }) {
  const titleId = useId();
  const ref = useRef(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => {
      if (dialog.open) dialog.close();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className={wide ? 'modal modal-wide' : 'modal'}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
      onClick={(event) => {
        if (event.target === ref.current) close();
      }}
    >
      <div className="modal-content">
        <div className="modal-title">
          <div>
            <h2 id={titleId}>{title}</h2>
            {subtitle && <p>{subtitle}</p>}
          </div>
          <button aria-label="关闭" className="icon-button" onClick={close}>
            <X size={19} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

export function Field({ label, ...props }) {
  return (
    <label className="field">
      <span>{label}</span>
      <input {...props} />
    </label>
  );
}

export function Select({ items, label, icon: Icon, ...props }) {
  const [portal, setPortal] = useState(null);
  const triggerRef = useCallback((node) => {
    if (node) setPortal(node.closest('dialog'));
  }, []);
  return (
    <SelectPrimitive.Root {...props}>
      <SelectPrimitive.Trigger
        className="select-trigger"
        aria-label={label}
        ref={triggerRef}
      >
        {Icon ? <Icon size={15} /> : null}
        <SelectPrimitive.Value placeholder="请选择" />
        <SelectPrimitive.Icon asChild>
          <ChevronDown size={14} />
        </SelectPrimitive.Icon>
      </SelectPrimitive.Trigger>
      <SelectPrimitive.Portal container={portal || undefined}>
        <SelectPrimitive.Content
          className="select-menu"
          position="popper"
          sideOffset={6}
          align="end"
        >
          <SelectPrimitive.Viewport>
            {items.map(({ value, text }) => (
              <SelectPrimitive.Item
                className="select-item"
                value={value}
                key={value}
              >
                <SelectPrimitive.ItemText>{text}</SelectPrimitive.ItemText>
                <SelectPrimitive.ItemIndicator className="select-tick">
                  <Check size={14} />
                </SelectPrimitive.ItemIndicator>
              </SelectPrimitive.Item>
            ))}
          </SelectPrimitive.Viewport>
        </SelectPrimitive.Content>
      </SelectPrimitive.Portal>
    </SelectPrimitive.Root>
  );
}

export function Tabs({ items, value, onValueChange, children }) {
  return (
    <TabsPrimitive.Root value={value} onValueChange={onValueChange}>
      <TabsPrimitive.List className="tabs-list" aria-label="节点视图">
        {items.map(([id, title]) => (
          <TabsPrimitive.Trigger key={id} value={id} className="tab-trigger">
            {title}
          </TabsPrimitive.Trigger>
        ))}
      </TabsPrimitive.List>
      {children}
    </TabsPrimitive.Root>
  );
}

export function Tab({ value, active, children }) {
  return (
    <TabsPrimitive.Content
      value={value}
      forceMount
      hidden={!active}
      className="tab-content"
    >
      {children}
    </TabsPrimitive.Content>
  );
}

export function DeleteButton({ label, detail, onDelete, disabled }) {
  return (
    <ConfirmButton
      label={label}
      detail={detail}
      onConfirm={onDelete}
      disabled={disabled}
      kind="danger-ghost"
      confirmKind="danger"
      confirmText="确认删除"
    >
      <Trash2 size={15} />
      删除
    </ConfirmButton>
  );
}

export function ConfirmButton({
  label,
  detail,
  onConfirm,
  disabled,
  children,
  kind = 'secondary',
  confirmKind = 'primary',
  confirmText = '确认',
}) {
  const [open, setOpen] = useState(false);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState('');
  return (
    <>
      <Button
        kind={kind}
        type="button"
        disabled={disabled}
        onClick={() => {
          setError('');
          setOpen(true);
        }}
        aria-label={label}
      >
        {children}
      </Button>
      {open ? (
        <Modal
          title={label}
          subtitle={detail}
          close={() => {
            if (!running) setOpen(false);
          }}
        >
          {error ? (
            <p className="error" role="alert">
              {error}
            </p>
          ) : null}
          <div className="form-footer">
            <Button disabled={running} onClick={() => setOpen(false)}>
              取消
            </Button>
            <Button
              kind={confirmKind}
              disabled={running}
              onClick={async () => {
                setRunning(true);
                try {
                  await onConfirm();
                  setOpen(false);
                } catch (failure) {
                  setError(failure.message);
                } finally {
                  setRunning(false);
                }
              }}
            >
              {confirmText}
            </Button>
          </div>
        </Modal>
      ) : null}
    </>
  );
}
