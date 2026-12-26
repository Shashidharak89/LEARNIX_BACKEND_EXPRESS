import { QPSubjectsService } from "../question-papers/v1/subjects/subjects.service.js";
import { PublicUpdatesService } from "../updates/public/public-updates.service.js";
import { ResourceService } from "../resources/resource.service.js";
import { SMSearchService } from "../study-materials/v1/search/search.service.js";

function categoryResult(result, recordsKey, titleFor, subtitleFor = () => "") {
  const records = result?.[recordsKey] || result?.data || [];
  return {
    count: Number(result?.pagination?.total || 0),
    items: records.slice(0, 3).map((record) => ({
      id: String(record._id || record.id || ""),
      title: String(titleFor(record) || "Untitled"),
      subtitle: String(subtitleFor(record) || ""),
    })),
  };
}

const emptyCategory = () => ({ count: 0, items: [] });

export class HomeSearchService {
  static async search(rawQuery) {
    const query = String(rawQuery || "").trim().slice(0, 120);
    if (!query) {
      return {
        query,
        questionPapers: emptyCategory(),
        updates: emptyCategory(),
        resources: emptyCategory(),
        studyMaterials: emptyCategory(),
      };
    }

    const results = await Promise.allSettled([
      QPSubjectsService.getSubjects({ page: 1, size: 3, limit: 3, keyword: query }),
      PublicUpdatesService.getUpdates({ page: 1, size: 3, keyword: query }),
      ResourceService.getResources({ page: 1, size: 3, keyword: query }),
      SMSearchService.searchSubjects({ page: 1, limit: 3, q: query }),
    ]);
    const value = (index) => results[index].status === "fulfilled" ? results[index].value : null;

    return {
      query,
      questionPapers: value(0)
        ? categoryResult(value(0), "data", (item) => item.name)
        : emptyCategory(),
      updates: value(1)
        ? categoryResult(value(1), "updates", (item) => item.title, (item) => item.author?.name)
        : emptyCategory(),
      resources: value(2)
        ? categoryResult(value(2), "resources", (item) => item.topic, (item) => item.subject)
        : emptyCategory(),
      studyMaterials: value(3)
        ? categoryResult(value(3), "data", (item) => item.name, (item) => item.course?.name)
        : emptyCategory(),
    };
  }
}
