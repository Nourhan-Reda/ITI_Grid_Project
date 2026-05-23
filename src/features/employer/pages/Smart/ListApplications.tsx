import { useState, useMemo } from "react";
import type { ApplicationsList } from "../../../../type/application";
import DataTableComponent from "../../components/Table";
import {
  useDeleteApplications,
  useJobApplications,
  useListApplications,
  useUpdateStatus,
} from "../../hooks/useApplications";
import {
  Eye,
  MessageSquareText,
  Pencil,
  Printer,
  Trash2,
  User,
} from "lucide-react";
import { handleDeleteModal } from "../../components/DeleteModal";
import { useNavigate, useParams } from "react-router";
import { handleUpdateStatusModal } from "./components/UpdateModel";
import { GetApplicationDetails } from "./GetApplicationDetails";
import useApplicationInfo from "../../hooks/useApplicationsInfo";
import GenericFilter from "../../components/GenericFilter";
import SearchBarDashboard from "../../components/Search";
import { Button } from "../../../common/components/Button";
import Title from "../../../common/components/Title";
import { format } from "date-fns";
import { useJob } from "../../hooks/useJob";
import { useSearchCandidatesBySkills } from "../../hooks/useSearchCandidates";

export const ListApplications = () => {
  const [filter, setFilter] = useState("");
  const [search, setSearch] = useState("");
  const [viewMode, setViewMode] = useState<"fit" | "all">("fit"); // Default to Fit
  const { deleteItem } = useDeleteApplications();
  const [selectedCandidateId, setSelectedCandidateId] = useState<number | null>(
    null
  );
  const { updateItem } = useUpdateStatus();
  const { data: candidateData, isLoading: isCandidateLoading } =
    useApplicationInfo(selectedCandidateId);
  const navigate = useNavigate();
  const { id } = useParams();

  const { data: jobDetailsData } = useJob(id);
  const currentJob = jobDetailsData;

  const skillIds = useMemo(() => {
    const skills = currentJob?.skills || [];
    return skills.map(s => typeof s === 'object' ? s.id : s);
  }, [currentJob]);

  const { data: matchedCandidatesData } = useSearchCandidatesBySkills(skillIds);
  const matchedCandidates = matchedCandidatesData?.data || [];

  const listApps = useListApplications(filter, search);
  const jobApps = useJobApplications(id, filter, search);

  const rawData = id === undefined ? listApps.data?.data : jobApps.data?.data;
  const isLoading = id === undefined ? listApps.isLoading : jobApps.isLoading;

  const filteredData = useMemo(() => {
    if (!rawData) return [];
    
    // Normalize job skill IDs to string array for reliable matching
    const jobSkills = currentJob?.skills || [];
    const jobSkillIds = jobSkills.map(s => String(typeof s === 'object' ? s.id : s));
    
    // Enrich with match scores if possible
    const enriched = (rawData as ApplicationsList[]).map((app) => {
      let score = Number(app.relevance_percentage) || 0;
      
      // 1. Try calculation from available skill lists (primary logic)
      // Check root skills, candidate skills, or user skills
      const candidateSkills = app.skills || app.candidate?.skills || [];
      
      if (score === 0 && candidateSkills.length > 0 && jobSkillIds.length > 0) {
        const matchingSkills = candidateSkills.filter((s) => {
          const sid = String(typeof s === 'object' ? s.id : s);
          return jobSkillIds.includes(sid);
        });
        const matchingCount = matchingSkills.length;
        score = Math.round((matchingCount / jobSkillIds.length) * 100);
      }

      // 2. Try calculation from root counts (backup)
      if (score === 0 && Number(app.total_searched_skills) > 0) {
        score = Math.round((Number(app.matching_skills_count) / Number(app.total_searched_skills)) * 100);
      }
      
      // 3. Try fallback to search results
      if (score === 0 && matchedCandidates.length > 0) {
        const match = matchedCandidates.find((c: any) => {
          const cid = String(app.user_id || app.candidate?.candidate_id || app.candidate?.id || app.id);
          const uemail = String(app.user?.email || app.candidate?.email || "").toLowerCase();
          
          return (
            String(c.user?.id) === cid || 
            String(c.id) === cid ||
            String(c.user_id) === cid ||
            (c.user?.email && uemail && String(c.user.email).toLowerCase() === uemail)
          );
        });
        
        if (match) {
          score = Number(match.relevance_percentage) || 0;
          if (score === 0 && Number(match.total_searched_skills) > 0) {
            score = Math.round((Number(match.matching_skills_count) / Number(match.total_searched_skills)) * 100);
          }
          return {
            ...app,
            relevance_percentage: score,
            relevance_label: match.relevance_label
          } as ApplicationsList;
        }
      }
      
      return {
        ...app,
        relevance_percentage: score
      } as ApplicationsList;
    });

    if (viewMode === "fit") {
      return enriched.filter((app) => {
        const percentage = app.relevance_percentage ?? 0;
        return percentage >= 70; 
      });
    }
    
    return enriched.filter((app) => {
      const percentage = app.relevance_percentage ?? 0;
      return percentage < 70; 
    });
  }, [rawData, viewMode, matchedCandidates, currentJob]);

  const columns = [
    {
      name: "ID",
      selector: (row: ApplicationsList) => row.id ?? 0,
      sortable: true,
      width: "80px",
    },
    {
      name: "Job Title",
      selector: (row: ApplicationsList) => row.job_post.title ?? "",
      sortable: true,
    },
    {
      name: "Updated at",
      selector: (row: ApplicationsList) =>
        format(new Date(row.updated_at), "dd/M/yyyy") ?? "",
      sortable: true,
      width: "120px",
    },
    {
      name: "Name",
      selector: (row: ApplicationsList) => row.user?.name || row.candidate?.name || "",
      sortable: true,
      width: "120px",
    },
    {
      name: "Email",
      selector: (row: ApplicationsList) => row.user?.email || row.candidate?.email || "",
      sortable: true,
      width: "180px",
    },
    {
      name: "Phone",
      selector: (row: ApplicationsList) => row.user?.phone || row.candidate?.phone || 0,
      sortable: true,
      width: "150px",
    },
    {
      name: "Match Score",
      selector: (row: ApplicationsList) => row.relevance_percentage ?? 0,
      sortable: true,
      cell: (row: ApplicationsList) => {
        const score = row.relevance_percentage ?? 0;
        if (score === 0) return <span className="text-gray-400 font-mono">--</span>;
        return (
          <span className={`font-bold text-sm tabular-nums ${score >= 70 ? 'text-emerald-700' : 'text-amber-700'}`}>
            {score}%
          </span>
        );
      },
      width: "140px",
    },
    {
      name: "Status",
      selector: (row: ApplicationsList) => row.status ?? "",
      sortable: true,
      cell: (row: ApplicationsList) => (
        <span
          className={`badge ${
            row.status == "pending"
              ? "bg-yellow-100 px-3 py-1 rounded-full"
              : row.status == "accepted"
              ? "bg-green-700 text-white px-3 py-1 rounded-full"
              : "bg-red-800 text-white px-3 py-1 rounded-full"
          }`}
        >
          {toTitle(row.status)}
        </span>
      ),
      width: "120px",
    },
    {
      name: "Actions",
      cell: (row: ApplicationsList) => (
        <div className="row flex-row flex ">
          <Eye
            onClick={() => setSelectedCandidateId(row.id)}
            className="px-1 cursor-pointer"
          />
          <User
            onClick={() => {
              const cid = row.candidate?.candidate_id || row.candidate?.id || row.user_id || row.user?.id;
              if (cid) navigate(`/employerlayout/candidate/${cid}`);
            }}
            className="px-1 cursor-pointer"
            color="grey"
          />
          <MessageSquareText
            color="darkRed"
            onClick={() => {
              const uid = row.user?.id || row.user_id || row.candidate?.id;
              if (uid) navigate(`/employerlayout/chat/${uid}`);
            }}
            className="px-1 cursor-pointer"
          />
          <Pencil
            color="orange"
            onClick={() => handleEdit(row)}
            className="px-1 "
          />
          <Trash2
            color="red"
            onClick={() => handleDelete(row.id)}
            className="px-1 cursor-pointer"
          />
        </div>
      ),
      width: "150px",
    },
  ];

  const handleEdit = (row: ApplicationsList) => {
    handleUpdateStatusModal({
      title: "Update Application Status",
      id: row.id!,
      updateFn: (id: number, status: string) =>
        updateItem({
          id,
          status,
          candidate_id: row.candidate.id,
          job_post_id: row.job_post.id!,
        }),
    });
  };

  const handleDelete = (id: number) => {
    handleDeleteModal({
      title: "Are you sure that you want to remove this application",
      id: id,
      deleteFn: () => deleteItem(id),
    });
  };

  const toTitle = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

  const handlePrint = () => {
    window.print();
  };

  return (
    <>
      {!selectedCandidateId ? (
        <div>
          <Title title="Applications List" />
          <div className="flex md:flex-row flex-col justify-between items-center md:mb-0 mb-4">
            <SearchBarDashboard
              placeHolder={"Search job title"}
              value={search}
              handleChange={(e) => setSearch(e.target.value)}
            />
            <div className="flex flex-row justify-end items-center">
              <GenericFilter
                label={"Status"}
                items={[
                  { name: "Accepted", value: "accepted" },
                  { name: "Pending", value: "pending" },
                  { name: "Rejected", value: "rejected" },
                ]}
                value={filter}
                onChange={(value) => setFilter(value?.toString() ?? "")}
              />
              <Button
                onClick={handlePrint}
                className="ms-8 px-3 py-2 text-sm bg-red-900 text-white rounded-md"
              >
                <Printer />
              </Button>
            </div>
          </div>
          <div className="flex justify-between items-center mb-6">
            <div className="flex bg-gray-100 p-1 rounded-xl w-fit border border-gray-200 shadow-inner">
              <button
                onClick={() => setViewMode("fit")}
                className={`px-6 py-2 rounded-lg text-sm font-bold transition-all duration-300 flex items-center gap-2 ${
                  viewMode === "fit"
                    ? "bg-white text-red-800 shadow-md ring-1 ring-gray-200"
                    : "text-gray-500 hover:text-gray-700 hover:bg-gray-50"
                }`}
              >
                <span className={`w-2 h-2 rounded-full ${viewMode === "fit" ? "bg-green-500 animate-pulse" : "bg-gray-300"}`}></span>
                Fit Candidates
              </button>
              <button
                onClick={() => setViewMode("all")}
                className={`px-6 py-2 rounded-lg text-sm font-bold transition-all duration-300 flex items-center gap-2 ${
                  viewMode === "all"
                    ? "bg-white text-red-800 shadow-md ring-1 ring-gray-200"
                    : "text-gray-500 hover:text-gray-700 hover:bg-gray-50"
                }`}
              >
                <span className={`w-2 h-2 rounded-full ${viewMode === "all" ? "bg-amber-500 animate-pulse" : "bg-gray-300"}`}></span>
                Other Candidates
              </button>
            </div>
            
            <div className="text-right">
              <p className="text-sm font-medium text-gray-400 uppercase tracking-widest">
                {viewMode === "fit" ? "Sourcing Top Talent" : "Reviewing All Applicants"}
              </p>
              <p className="text-xs text-gray-500 mt-1">
                Showing {filteredData.length} {viewMode === "fit" ? "matched" : "other"} profiles
              </p>
            </div>
          </div>

          <DataTableComponent
            columns={columns}
            data={filteredData}
            loading={isLoading}
          />
        </div>
      ) : (
        <GetApplicationDetails
          data={candidateData}
          isLoading={isCandidateLoading}
          onBack={() => setSelectedCandidateId(null)}
        />
      )}
    </>
  );
};
