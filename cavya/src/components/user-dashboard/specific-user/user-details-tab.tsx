import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import UserInfoForm from "./user-info-form";
import { ProcessedUserInfo } from "@/app/(dashboard)/(ADMIN)/user-dashboard/[user_id]/page";
import { UserInfoSkeleton } from "./Skeletons";

interface UserDetailsTabProps {
  user: ProcessedUserInfo;
  loading: boolean;
}

export default function UserDetailsTab({ user, loading }: UserDetailsTabProps) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>User Information</CardTitle>
        <CardDescription>View and edit user details</CardDescription>
      </CardHeader>
      <CardContent>
        {loading ? <UserInfoSkeleton /> : <UserInfoForm user={user} />}
      </CardContent>
    </Card>
  );
}
