// Fork: what a storage tank holds, in words (schema/fork/site-kinds.sql's
// oim_tank_content, as mappers wrote it).
import { t } from '../../core/i18n.ts'

export function contentLabel(content: string): string {
  const said: { [content: string]: string } = {
    fuel: t('sites.tank.fuel', 'Fuel (which one isn’t said)'),
    // Olive oil is written so too.
    oil: t('sites.tank.oil', 'Oil (which one isn’t said)'),
    gas: t('sites.tank.gas', 'Gas (which one isn’t said)'),
    natural_gas: t('sites.tank.natural-gas', 'Natural gas'),
    lng: t('sites.tank.lng', 'Liquefied natural gas (LNG)'),
    lpg: t('sites.tank.lpg', 'Liquefied petroleum gas (LPG)'),
    propane: t('sites.tank.propane', 'Propane'),
    propane_gas: t('sites.tank.propane', 'Propane'),
    butane: t('sites.tank.butane', 'Butane'),
    petroleum: t('sites.tank.petroleum', 'Petroleum'),
    diesel: t('sites.tank.diesel', 'Diesel'),
    kerosene: t('sites.tank.kerosene', 'Kerosene'),
    hydrogen: t('sites.tank.hydrogen', 'Hydrogen'),
    biogas: t('sites.tank.biogas', 'Biogas')
  }
  return said[content] ?? content.replaceAll('_', ' ')
}
