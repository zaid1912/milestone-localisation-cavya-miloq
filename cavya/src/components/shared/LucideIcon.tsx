import { FC } from "react";
import * as Icons from "lucide-react";
import { LucideProps } from "lucide-react";

type LucideIconProps = LucideProps & {
    name: keyof typeof Icons;
};

const LucideIcon: FC<LucideIconProps> = ({ name, ...props }) => {
    const Icon = Icons[name] as FC<LucideProps>;

    if (!Icon) return null;

    return <Icon {...props} />;
};

export default LucideIcon;
