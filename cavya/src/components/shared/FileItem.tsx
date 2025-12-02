import { FC } from "react";
import { getIconByExtension } from "@/utils/constants";
import LucideIcon from "@/components/shared/LucideIcon";
import * as Tooltip from "@radix-ui/react-tooltip";

type FileItemProps = {
    fileName: string;
    length?: number;
};

const FileItem: FC<FileItemProps> = ({ fileName, length = 35 }) => {
    const iconData = getIconByExtension(fileName);

    const shouldTruncate = fileName.length > length;
    const displayName = shouldTruncate ? `${fileName.substring(0, length)}…` : fileName;

    return (
        <div className="flex items-center space-x-2">
            <LucideIcon
                name={iconData.icon as keyof typeof import("lucide-react")}
                color={iconData.color}
                size={24}
            />
            {shouldTruncate ? (
                <Tooltip.Provider>
                    <Tooltip.Root>
                        <Tooltip.Trigger asChild>
              <span className="truncate max-w-[200px] cursor-default">
                {displayName}
              </span>
                        </Tooltip.Trigger>
                        <Tooltip.Portal>
                            <Tooltip.Content
                                className="z-50 rounded bg-black px-2 py-1 text-xs text-white shadow-sm"
                                side="top"
                                sideOffset={5}
                            >
                                {fileName}
                                <Tooltip.Arrow className="fill-black" />
                            </Tooltip.Content>
                        </Tooltip.Portal>
                    </Tooltip.Root>
                </Tooltip.Provider>
            ) : (
                <span>{fileName}</span>
            )}
        </div>
    );
};

export default FileItem;
