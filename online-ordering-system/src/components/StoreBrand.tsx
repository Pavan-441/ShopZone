import { useSettings } from '../context/SettingsContext';
import { storeLogo } from '../core/storeBrand';

/** The store's logo and name, as the header and footer show them. The last word of the name is highlighted. */
export function StoreBrand({ size }: { size: number }) {
  const { settings, storeName } = useSettings();
  const lastWord = storeName.lastIndexOf(' ') + 1;
  return (
    <>
      <img src={storeLogo(settings)} alt="" width={size} height={size} />
      <span className="sz-brand-name">
        {storeName.slice(0, lastWord)}
        {lastWord > 0 ? <b>{storeName.slice(lastWord)}</b> : storeName}
      </span>
    </>
  );
}
