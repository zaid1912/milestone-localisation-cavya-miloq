import { FC } from "react";
import { getIconByExtension } from "@/utils/constants";
import LucideIcon from "@/components/shared/LucideIcon";
import * as Tooltip from "@radix-ui/react-tooltip";

type FileItemProps = {
  fileName: string;
  filenames?: string[];
  length?: number;
};

const GroupedFileItem: FC<FileItemProps> = ({ fileName, filenames = [], length = 125 }) => {
  const iconData = getIconByExtension(fileName);
  const hasMultipleFiles = filenames && filenames.length > 1; // More than 1 file
  const maxFileNameLength = length;
  // Filter out duplicates and fileName from filenames
  const otherFiles = filenames.filter((name) => name !== fileName);

  // Create display text: fileName + one other if available
  const displayText =
    otherFiles.length > 0
      ? `${fileName}, ${otherFiles[0]}${otherFiles.length > 1 ? "..." : ""}`
      : fileName.length > maxFileNameLength ? `${fileName.substring(0, maxFileNameLength)}...` : fileName;

  // Always show tooltip for multiple files
  const shouldShowTooltip = hasMultipleFiles || fileName.length > maxFileNameLength;

  return (
    <div className="flex items-center space-x-2">
      <LucideIcon
        name={iconData.icon as keyof typeof import("lucide-react")}
        color={iconData.color}
        size={24}
      />

      {shouldShowTooltip ? (
        <Tooltip.Provider>
          <Tooltip.Root>
            <Tooltip.Trigger asChild>
              <span className="cursor-default truncate max-w-[200px]">
                {displayText}
              </span>
            </Tooltip.Trigger>
            <Tooltip.Portal>
              <Tooltip.Content
                className="z-50 rounded-md bg-white border border-gray-200 px-3 py-2 text-sm text-gray-800 shadow-md"
                side="top"
                sideOffset={5}
                align="start"
                alignOffset={-10}
              >
                <div className="overflow-y-auto">
                  <h4 className="font-medium text-gray-900 mb-2 pb-1 border-b border-gray-100">
                    Files ({filenames.length})
                  </h4>
                  <ul className="space-y-2">
                    {filenames.map((name, index) => (
                      <li key={index} className="flex items-center space-x-2">
                        <LucideIcon
                          name={
                            getIconByExtension(name)
                              .icon as keyof typeof import("lucide-react")
                          }
                          color={getIconByExtension(name).color}
                          size={16}
                        />
                        <span className="text-gray-700">{name}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <Tooltip.Arrow className="fill-white" />
              </Tooltip.Content>
            </Tooltip.Portal>
          </Tooltip.Root>
        </Tooltip.Provider>
      ) : (
        <span>{displayText}</span>
      )}
    </div>
  );
};

export default GroupedFileItem;
