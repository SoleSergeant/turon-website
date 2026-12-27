
import React from 'react';
import { Edit, Trash2, Link, ExternalLink } from 'lucide-react';
import { Resource } from './types';
import { getCategoryIcon } from './resourcesConfig';
import { CustomButton } from '@/components/ui/custom-button';
import ScrollX from '@/components/ScrollX';

interface ResourceListProps {
  resources: Resource[];
  handleEdit: (resource: Resource) => void;
  handleDelete: (id: string) => void;
  setIsEditing: React.Dispatch<React.SetStateAction<boolean>>;
}

const ResourceList: React.FC<ResourceListProps> = ({
  resources,
  handleEdit,
  handleDelete,
  setIsEditing,
}) => {
  if (resources.length === 0) {
    return (
      <div className="bg-white p-8 rounded-lg shadow-sm text-center">
        <p className="text-gray-500 mb-4">No resources found</p>
        <button
          onClick={() => setIsEditing(true)}
          className="text-panel-600 hover:text-panel-800 font-medium"
        >
          Create your first resource
        </button>
      </div>
    );
  }

  return (
    <ScrollX className="rounded-lg bg-white shadow-sm">
      <table className="w-full">
        <thead className="bg-gray-50">
          <tr>
            <th className="hidden px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500 sm:table-cell sm:px-6">Category</th>
            <th className="px-4 sm:px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Title</th>
            <th className="hidden px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500 md:table-cell sm:px-6">Description</th>
            <th className="px-4 sm:px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Link</th>
            <th className="px-4 sm:px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">Actions</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-200">
          {resources.map((resource) => {
            const IconComponent = getCategoryIcon(resource.category);
            
            return (
              <tr key={resource.id} className="hover:bg-gray-50">
                <td className="hidden px-4 py-4 whitespace-nowrap sm:table-cell sm:px-6">
                  <div className="flex items-center">
                    <div className="mr-2">
                      <IconComponent size={18} className="text-panel-700" />
                    </div>
                    <span>{resource.category}</span>
                  </div>
                </td>
                <td className="px-4 sm:px-6 py-4">
                  <div className="text-sm font-medium text-gray-900">{resource.title}</div>
                  <div className="text-xs text-gray-500 sm:hidden">{resource.category}</div>
                </td>
                <td className="hidden px-4 py-4 sm:px-6 md:table-cell">
                  <div className="text-sm text-gray-500 line-clamp-2">{resource.description}</div>
                </td>
                <td className="px-4 sm:px-6 py-4">
                  <a 
                    href={resource.link} 
                    target="_blank" 
                    rel="noopener noreferrer"
                    className="text-panel-600 hover:text-panel-800 flex items-center"
                  >
                    <Link size={16} className="mr-1" />
                    <span className="text-sm">View</span>
                    <ExternalLink size={12} className="ml-1" />
                  </a>
                </td>
                <td className="px-4 sm:px-6 py-4 text-right text-sm font-medium whitespace-nowrap">
                  <button
                    onClick={() => handleEdit(resource)}
                    aria-label={`Edit ${resource.title}`}
                    className="p-2 text-panel-600 hover:text-panel-900"
                  >
                    <Edit size={18} />
                  </button>
                  <button
                    onClick={() => handleDelete(resource.id)}
                    aria-label={`Delete ${resource.title}`}
                    className="p-2 text-red-600 hover:text-red-900"
                  >
                    <Trash2 size={18} />
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </ScrollX>
  );
};

export default ResourceList;
