import { FC, ReactNode } from 'react';

import { Button } from 'app/atoms';
import { FireAnimatedEmoji } from 'app/atoms/fire-animated-emoji';
import { TestIDProps } from 'lib/analytics';
import { Link } from 'lib/woozie';

type PromoTagProps = TestIDProps & { label: ReactNode } & ({ to: string } | { onClick: EmptyFn });

const TAG_CLASS_NAME =
  'flex justify-center items-center gap-x-1 p-2 rounded-6 bg-white border-0.5 border-lines hover:bg-grey-4';

export const PromoTag: FC<PromoTagProps> = ({ label, testID, testIDProperties, ...action }) => {
  const content = (
    <>
      <FireAnimatedEmoji style={{ cursor: 'pointer' }} />
      <span className="text-font-small-bold">{label}</span>
    </>
  );

  return 'to' in action ? (
    <Link to={action.to} className={TAG_CLASS_NAME} testID={testID} testIDProperties={testIDProperties}>
      {content}
    </Link>
  ) : (
    <Button className={TAG_CLASS_NAME} onClick={action.onClick} testID={testID} testIDProperties={testIDProperties}>
      {content}
    </Button>
  );
};
