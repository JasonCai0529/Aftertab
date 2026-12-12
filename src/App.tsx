import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { useSession } from "./state/session";
import { BillsProvider } from "./state/bills";
import { FriendsProvider } from "./state/friends";
import { Layout } from "./components/Layout";
import { Loading } from "./components/bits";
import { AuthPage } from "./pages/AuthPage";
import { Overview } from "./pages/Overview";
import { BillsPage } from "./pages/BillsPage";
import { BillDetail } from "./pages/BillDetail";
import { EditBill } from "./pages/EditBill";
import { NewBill } from "./pages/NewBill";
import { ImportPage } from "./pages/ImportPage";
import { ApplePayPage } from "./pages/ApplePayPage";
import { PeoplePage } from "./pages/PeoplePage";
import { PersonPage } from "./pages/PersonPage";
import { Settings } from "./pages/Settings";
import { TagPage, TagsPage } from "./pages/TagsPage";
import { NotFound } from "./pages/NotFound";
import { FinishSignUp } from "./pages/FinishSignUp";

function SignedInApp() {
  const session = useSession();
  const location = useLocation();
  if (session.status === "loading") return <Loading message="Loading…" />;
  if (session.status === "needsProfile")
    return <FinishSignUp user={session.user} />;
  if (session.status === "signedOut") {
    const next = location.pathname + location.search;
    return (
      <Navigate
        to={
          next === "/" ? "/signin" : `/signin?next=${encodeURIComponent(next)}`
        }
        replace
      />
    );
  }
  return (
    <BillsProvider key={session.profile.uid}>
      <FriendsProvider>
        <Layout />
      </FriendsProvider>
    </BillsProvider>
  );
}
/** A fresh form for each visit, including going from one imported bill to the next. */
function NewBillRoute() {
  const location = useLocation();
  return <NewBill key={location.key} />;
}

export function App() {
  return (
    <Routes>
      <Route path="/signin" element={<AuthPage />} />
      <Route element={<SignedInApp />}>
        <Route index element={<Overview />} />
        <Route path="bills" element={<BillsPage />} />
        <Route path="bills/:id" element={<BillDetail />} />
        <Route path="bills/:id/edit" element={<EditBill />} />
        <Route path="new" element={<NewBillRoute />} />
        <Route path="new/import" element={<ImportPage />} />
        <Route path="new/apple-pay" element={<ApplePayPage />} />
        <Route path="people" element={<PeoplePage />} />
        <Route path="people/:uid" element={<PersonPage />} />
        <Route path="tags" element={<TagsPage />} />
        <Route path="tags/:tag" element={<TagPage />} />
        <Route path="settings" element={<Settings />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}
