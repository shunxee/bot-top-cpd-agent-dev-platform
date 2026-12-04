import { useEffect, useRef } from 'react';
import { X } from 'lucide-react';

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

export function Modal({ title, subtitle, close, children }) {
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
      className="modal"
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
            <h2>{title}</h2>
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
