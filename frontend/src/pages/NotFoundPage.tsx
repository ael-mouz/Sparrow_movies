import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { ErrorTicket } from '../components/ErrorTicket';

export function NotFoundPage() {
  const { t } = useTranslation();
  return (
    <ErrorTicket code="404" label={t('errors.notFoundLabel')} title={t('notFound.title')} body={t('errors.notFoundBody')}>
      <Link to="/" className="btn btn-lamp">{t('notFound.back')}</Link>
      <Link to="/library" className="btn btn-quiet">{t('errors.browse')}</Link>
    </ErrorTicket>
  );
}
