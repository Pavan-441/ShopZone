import { Link } from 'react-router-dom';
import { useSettings } from '../context/SettingsContext';
import { useStorePath } from '../core/storefront';

/** Takes the place of every shopping page while a store has its online shop switched off. Past orders stay reachable. */
export function ShopClosedPage() {
  const { settings, storeName } = useSettings();
  const pLink = useStorePath();
  return (
    <div className="container page">
      <div className="card empty">
        <div className="empty-icon"><i className="fas fa-store-slash" /></div>
        <h1>{storeName} is not selling online</h1>
        <p>You can still buy at the store.</p>
        {settings?.address && <p><i className="fas fa-location-dot" /> {settings.address}</p>}
        {settings?.phone && <p><i className="fas fa-phone" /> <a href={`tel:${settings.phone.replace(/[^\d+]/g, '')}`}>{settings.phone}</a></p>}
        <div className="row wrap" style={{ justifyContent: 'center', gap: 10 }}>
          <Link to={pLink('/orders')} className="btn btn-primary">See my past orders</Link>
          <Link to={pLink('/contact')} className="btn btn-outline">Contact the store</Link>
        </div>
      </div>
    </div>
  );
}
